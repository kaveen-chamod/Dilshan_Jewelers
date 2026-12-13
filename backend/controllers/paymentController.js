const { matchedData } = require("express-validator");
const Customer = require("../models/Customer");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const ApiError = require("../utils/ApiError");
const paymentService = require("../services/paymentService");

const PAYMENT_FIELDS =
  "paymentReference loan customer collector amountCents paymentDate paymentMethod referenceNumber notes allocations remainingLoanBalanceCents createdBy createdAt";
const LOAN_FIELDS = "_id totalRepaymentCents status";
const CUSTOMER_FIELDS = "_id fullName nic";
const USER_FIELDS = "_id name role";

const safePaymentError = (error) => {
  if (error instanceof ApiError) {
    return error;
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Payment details are invalid.");
  }
  return new Error("Payment data operation failed.");
};

const withPaymentErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safePaymentError(error));
  }
};

const serializeReference = (reference, fields) => {
  if (!reference) {
    return null;
  }
  const id = (reference._id || reference).toString();
  if (typeof reference !== "object" || !reference._id) {
    return { id };
  }
  return {
    id,
    ...Object.fromEntries(fields.map((field) => [field, reference[field]])),
  };
};

const serializePayment = (payment, includeCustomerNic = true) => ({
  id: payment._id.toString(),
  paymentReference: payment.paymentReference,
  loan: serializeReference(payment.loan, ["totalRepaymentCents", "status"]),
  customer: serializeReference(
    payment.customer,
    includeCustomerNic ? ["fullName", "nic"] : ["fullName"],
  ),
  collector: payment.collector
    ? serializeReference(payment.collector, ["name"])
    : null,
  amountCents: payment.amountCents,
  paymentDate: payment.paymentDate,
  paymentMethod: payment.paymentMethod,
  referenceNumber: payment.referenceNumber || null,
  notes: payment.notes || null,
  allocations: payment.allocations.map((allocation) => ({
    installmentId: (allocation.installment?._id || allocation.installment).toString(),
    installmentNumber: allocation.installmentNumber,
    dueDate: allocation.dueDate,
    amountCents: allocation.amountCents,
    outstandingAfterCents: allocation.outstandingAfterCents,
    statusAfter: allocation.statusAfter,
  })),
  remainingLoanBalanceCents: payment.remainingLoanBalanceCents,
  createdBy: serializeReference(payment.createdBy, ["name", "role"]),
  createdAt: payment.createdAt,
});

const populatePayment = (query) =>
  query
    .populate("loan", LOAN_FIELDS)
    .populate("customer", CUSTOMER_FIELDS)
    .populate("collector", USER_FIELDS)
    .populate("createdBy", USER_FIELDS);

const parsePagination = (data) => ({
  page: data.page || 1,
  limit: data.limit || 10,
});

const listPaymentRecords = async (
  filter,
  pagination,
  res,
  includeCustomerNic = true,
) => {
  const offset = (pagination.page - 1) * pagination.limit;
  const [payments, totalCount] = await Promise.all([
    populatePayment(
      Payment.find(filter)
        .select(PAYMENT_FIELDS)
        .sort({ paymentDate: -1, createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(pagination.limit),
    ),
    Payment.countDocuments(filter),
  ]);
  res.status(200).json({
    status: "ok",
    payments: payments.map((payment) =>
      serializePayment(payment, includeCustomerNic),
    ),
    pagination: {
      ...pagination,
      totalCount,
      totalPages: Math.ceil(totalCount / pagination.limit),
    },
  });
};

const recordPayment = withPaymentErrors(async (req, res) => {
  const paymentData = matchedData(req, { locations: ["body"] });
  const input = {
    ...paymentData,
    referenceNumber: paymentData.referenceNumber?.trim() || null,
    notes: paymentData.notes?.trim() || null,
  };
  const result = await paymentService.recordPayment(
    input,
    req.user._id,
    req.user.role,
  );
  const payment = result.payment.toObject
    ? result.payment.toObject()
    : result.payment;
  payment.loan = result.loan || payment.loan;
  payment.customer = result.customer || payment.customer;

  res.status(result.replayed ? 200 : 201).json({
    status: "ok",
    payment: serializePayment(payment, req.user.role !== "collector"),
    notification: result.notification
      ? {
          deliveryStatus: result.notification.status,
          lastFailureReason: result.notification.lastFailureReason || null,
        }
      : null,
  });
});

const listPayments = withPaymentErrors(async (req, res) => {
  const filters = matchedData(req, { locations: ["query"] });
  if (
    filters.fromDate &&
    filters.toDate &&
    filters.fromDate > filters.toDate
  ) {
    throw new ApiError(400, "From date must not be after to date.");
  }

  const filter = {};
  if (filters.loanId) filter.loan = filters.loanId;
  if (filters.customerId) filter.customer = filters.customerId;
  if (filters.paymentMethod) filter.paymentMethod = filters.paymentMethod;
  if (filters.fromDate || filters.toDate) {
    filter.paymentDate = {};
    if (filters.fromDate) filter.paymentDate.$gte = filters.fromDate;
    if (filters.toDate) filter.paymentDate.$lte = filters.toDate;
  }

  await listPaymentRecords(filter, parsePagination(filters), res);
});

const getPayment = withPaymentErrors(async (req, res) => {
  const payment = await populatePayment(
    Payment.findById(req.params.id).select(PAYMENT_FIELDS),
  );
  if (!payment) {
    throw new ApiError(404, "Payment not found.");
  }
  if (
    req.user.role === "collector" &&
    String(payment.collector?._id || payment.collector) !==
      String(req.user._id)
  ) {
    throw new ApiError(404, "Payment not found.");
  }
  if (req.user.role === "collector") {
    const assignedCustomer = await Customer.findOne({
      _id: payment.customer?._id || payment.customer,
      assignedCollector: req.user._id,
      isActive: true,
    }).select("_id");
    if (!assignedCustomer) {
      throw new ApiError(404, "Payment not found.");
    }
  }
  res.status(200).json({
    status: "ok",
    payment: serializePayment(payment, req.user.role !== "collector"),
  });
});

const getLoanPayments = withPaymentErrors(async (req, res) => {
  const loan = await Loan.findById(req.params.loanId).select("_id customer");
  if (!loan) {
    throw new ApiError(404, "Loan not found.");
  }
  let filter = { loan: loan._id };
  if (req.user.role === "collector") {
    const assignedCustomer = await Customer.findOne({
      _id: loan.customer,
      assignedCollector: req.user._id,
      isActive: true,
    }).select("_id");
    if (!assignedCustomer) {
      throw new ApiError(404, "Loan not found.");
    }
    filter.collector = req.user._id;
  }
  const filters = matchedData(req, { locations: ["query"] });
  await listPaymentRecords(
    filter,
    parsePagination(filters),
    res,
    req.user.role !== "collector",
  );
});

const getCustomerPayments = withPaymentErrors(async (req, res) => {
  const customer =
    req.user.role === "collector"
      ? await Customer.findOne({
          _id: req.params.customerId,
          assignedCollector: req.user._id,
          isActive: true,
        }).select("_id")
      : await Customer.findById(req.params.customerId).select("_id");
  if (!customer) {
    throw new ApiError(404, "Customer not found or not assigned to you.");
  }
  const filters = matchedData(req, { locations: ["query"] });
  const filter = { customer: customer._id };
  if (req.user.role === "collector") {
    filter.collector = req.user._id;
  }
  await listPaymentRecords(
    filter,
    parsePagination(filters),
    res,
    req.user.role !== "collector",
  );
});

module.exports = {
  getCustomerPayments,
  getLoanPayments,
  getPayment,
  listPayments,
  recordPayment,
};
