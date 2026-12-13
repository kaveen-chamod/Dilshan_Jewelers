const { matchedData } = require("express-validator");
const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const ApiError = require("../utils/ApiError");
const shopSettingsService = require("../services/shopSettings");
const { dateKey } = require("../services/shopCalendar");

const CUSTOMER_FIELDS = "_id fullName phone";
const LOAN_FIELDS = "_id status totalRepaymentCents durationMonths";

const safeError = (error) => {
  if (error instanceof ApiError) return error;
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Collector request details are invalid.");
  }
  return new Error("Collector data operation failed.");
};

const withErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeError(error));
  }
};

const todayInShopTimezone = async () => {
  const settings = await shopSettingsService.getOrCreateShopSettings();
  return dateKey(new Date(), settings);
};

const safeSum = (records, field) =>
  Number(records.reduce((sum, record) => sum + BigInt(record[field] || 0), 0n));

const serializeInstallment = (item, today) => ({
  id: item._id.toString(),
  loan: {
    id: (item.loan?._id || item.loan).toString(),
    totalRepaymentCents: item.loan?.totalRepaymentCents,
  },
  customer: item.customer
    ? {
        id: item.customer._id.toString(),
        fullName: item.customer.fullName,
        phone: item.customer.phone,
      }
    : null,
  installmentNumber: item.installmentNumber,
  dueDate: item.dueDate,
  scheduledAmountCents: item.scheduledAmountCents,
  paidAmountCents: item.paidAmountCents,
  outstandingAmountCents: item.outstandingAmountCents,
  status:
    item.outstandingAmountCents > 0 &&
    item.dueDate < today &&
    item.status !== "PAID"
      ? "OVERDUE"
      : item.status,
});

const getDashboard = withErrors(async (req, res) => {
  const today = await todayInShopTimezone();
  const customers = await Customer.find({
    assignedCollector: req.user._id,
    isActive: true,
  }).select("_id");
  const customerIds = customers.map(({ _id }) => _id);

  if (!customerIds.length) {
    res.status(200).json({
      status: "ok",
      date: today,
      summary: {
        assignedCustomersCount: 0,
        todayScheduledCents: 0,
        todayCollectedCents: 0,
        todayRemainingCents: 0,
        overdueInstallmentCount: 0,
        overdueAmountCents: 0,
      },
      todayInstallments: [],
      overdueInstallments: [],
    });
    return;
  }

  const [todayInstallments, overdueInstallments, todayPayments] =
    await Promise.all([
      Installment.find({
        customer: { $in: customerIds },
        dueDate: today,
      })
        .select(
          "loan customer installmentNumber dueDate scheduledAmountCents paidAmountCents outstandingAmountCents status",
        )
        .populate("loan", LOAN_FIELDS)
        .populate("customer", CUSTOMER_FIELDS)
        .sort({ dueDate: 1, installmentNumber: 1 }),
      Installment.find({
        customer: { $in: customerIds },
        dueDate: { $lt: today },
        status: { $in: ["PENDING", "PARTIAL", "OVERDUE"] },
        outstandingAmountCents: { $gt: 0 },
      })
        .select(
          "loan customer installmentNumber dueDate scheduledAmountCents paidAmountCents outstandingAmountCents status",
        )
        .populate("loan", LOAN_FIELDS)
        .populate("customer", CUSTOMER_FIELDS)
        .sort({ dueDate: 1, installmentNumber: 1 }),
      Payment.find({
        collector: req.user._id,
        customer: { $in: customerIds },
        paymentDate: today,
      }).select("amountCents"),
    ]);

  res.status(200).json({
    status: "ok",
    date: today,
    summary: {
      assignedCustomersCount: customers.length,
      todayScheduledCents: safeSum(todayInstallments, "scheduledAmountCents"),
      todayCollectedCents: safeSum(todayPayments, "amountCents"),
      todayRemainingCents: safeSum(
        todayInstallments,
        "outstandingAmountCents",
      ),
      overdueInstallmentCount: overdueInstallments.length,
      overdueAmountCents: safeSum(
        overdueInstallments,
        "outstandingAmountCents",
      ),
    },
    todayInstallments: todayInstallments.map((item) =>
      serializeInstallment(item, today),
    ),
    overdueInstallments: overdueInstallments.map((item) =>
      serializeInstallment(item, today),
    ),
  });
});

const listAssignedCustomers = withErrors(async (req, res) => {
  const { search = "", page = 1, limit = 20 } = matchedData(req, {
    locations: ["query"],
  });
  const filter = {
    assignedCollector: req.user._id,
    isActive: true,
  };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = new RegExp(escaped, "i");
    filter.$or = [{ fullName: expression }, { phone: expression }];
  }

  const offset = (page - 1) * limit;
  const [customers, totalCount] = await Promise.all([
    Customer.find(filter)
      .select("_id fullName phone")
      .sort({ fullName: 1, _id: 1 })
      .skip(offset)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);
  res.status(200).json({
    status: "ok",
    customers: customers.map((customer) => ({
      id: customer._id.toString(),
      fullName: customer.fullName,
      phone: customer.phone,
    })),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

const getAssignedCustomer = withErrors(async (req, res) => {
  const customer = await Customer.findOne({
    _id: req.params.customerId,
    assignedCollector: req.user._id,
    isActive: true,
  }).select("_id fullName phone");
  if (!customer) {
    throw new ApiError(404, "Customer not found or not assigned to you.");
  }

  const today = await todayInShopTimezone();
  const loans = await Loan.find({
    customer: customer._id,
    status: "APPROVED",
  })
    .select(LOAN_FIELDS)
    .sort({ createdAt: -1 });
  const loanIds = loans.map(({ _id }) => _id);
  const installments = loanIds.length
    ? await Installment.find({ loan: { $in: loanIds } })
        .select(
          "loan installmentNumber dueDate scheduledAmountCents paidAmountCents outstandingAmountCents status",
        )
        .sort({ dueDate: 1, installmentNumber: 1 })
    : [];

  const installmentsByLoan = new Map();
  for (const installment of installments) {
    const loanId = installment.loan.toString();
    if (!installmentsByLoan.has(loanId)) installmentsByLoan.set(loanId, []);
    installmentsByLoan.get(loanId).push(installment);
  }

  res.status(200).json({
    status: "ok",
    date: today,
    customer: {
      id: customer._id.toString(),
      fullName: customer.fullName,
      phone: customer.phone,
    },
    loans: loans.map((loan) => {
      const schedule = installmentsByLoan.get(loan._id.toString()) || [];
      const totalPaidCents = safeSum(schedule, "paidAmountCents");
      const remainingBalanceCents = safeSum(
        schedule,
        "outstandingAmountCents",
      );
      return {
        id: loan._id.toString(),
        status: loan.status,
        durationMonths: loan.durationMonths,
        totalRepaymentCents: loan.totalRepaymentCents,
        totalPaidCents,
        remainingBalanceCents,
        installments: schedule.map((item) => ({
          id: item._id.toString(),
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          scheduledAmountCents: item.scheduledAmountCents,
          paidAmountCents: item.paidAmountCents,
          outstandingAmountCents: item.outstandingAmountCents,
          status:
            item.outstandingAmountCents > 0 &&
            item.dueDate < today &&
            item.status !== "PAID"
              ? "OVERDUE"
              : item.status,
        })),
      };
    }),
  });
});

module.exports = {
  getAssignedCustomer,
  getDashboard,
  listAssignedCustomers,
};
