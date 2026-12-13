const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const ApiError = require("../utils/ApiError");
const { dateKey } = require("../services/shopCalendar");
const shopSettingsService = require("../services/shopSettings");

const INSTALLMENT_FIELDS =
  "loan customer installmentNumber dueDate scheduledAmountCents paidAmountCents outstandingAmountCents status createdAt updatedAt";
const CUSTOMER_FIELDS = "_id fullName nic";
const LOAN_FIELDS = "_id durationMonths totalRepaymentCents status";

const safeInstallmentError = (error) => {
  if (error instanceof ApiError) {
    return error;
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Installment request details are invalid.");
  }
  return new Error("Installment data operation failed.");
};

const withInstallmentErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeInstallmentError(error));
  }
};

const serializeReference = (reference, fields = []) => {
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

const serializeInstallment = (installment, today) => {
  const status =
    installment.outstandingAmountCents > 0 &&
    installment.dueDate < today &&
    installment.status !== "PAID"
      ? "OVERDUE"
      : installment.status;

  return {
    id: installment._id.toString(),
    loan: serializeReference(installment.loan, [
      "durationMonths",
      "totalRepaymentCents",
      "status",
    ]),
    customer: serializeReference(installment.customer, ["fullName", "nic"]),
    installmentNumber: installment.installmentNumber,
    dueDate: installment.dueDate,
    scheduledAmountCents: installment.scheduledAmountCents,
    paidAmountCents: installment.paidAmountCents,
    outstandingAmountCents: installment.outstandingAmountCents,
    status,
  };
};

const loadShopToday = async () => {
  const settings = await shopSettingsService.getOrCreateShopSettings();
  return dateKey(new Date(), settings);
};

const summarizeInstallments = (installments) => {
  const totals = installments.reduce(
    (result, installment) => {
      result.scheduled += BigInt(installment.scheduledAmountCents);
      result.paid += BigInt(installment.paidAmountCents);
      result.outstanding += BigInt(installment.outstandingAmountCents);
      return result;
    },
    { scheduled: 0n, paid: 0n, outstanding: 0n },
  );
  return {
    installmentCount: installments.length,
    totalScheduledAmountCents: Number(totals.scheduled),
    totalPaidAmountCents: Number(totals.paid),
    totalOutstandingAmountCents: Number(totals.outstanding),
  };
};

const getLoanInstallments = withInstallmentErrors(async (req, res) => {
  const loan = await Loan.findById(req.params.id).select("_id");
  if (!loan) {
    throw new ApiError(404, "Loan not found.");
  }
  const installments = await Installment.find({ loan: loan._id })
    .select(INSTALLMENT_FIELDS)
    .sort({ installmentNumber: 1 });
  const today = await loadShopToday();

  res.status(200).json({
    status: "ok",
    installments: installments.map((item) => serializeInstallment(item, today)),
    summary: summarizeInstallments(installments),
  });
});

const getTodayInstallments = withInstallmentErrors(async (req, res) => {
  const today = await loadShopToday();
  const installments = await Installment.find({ dueDate: today })
    .select(INSTALLMENT_FIELDS)
    .populate("loan", LOAN_FIELDS)
    .populate("customer", CUSTOMER_FIELDS)
    .sort({ dueDate: 1, loan: 1, installmentNumber: 1 });

  res.status(200).json({
    status: "ok",
    date: today,
    installments: installments.map((item) => serializeInstallment(item, today)),
  });
});

const getOverdueInstallments = withInstallmentErrors(async (req, res) => {
  const today = await loadShopToday();
  const installments = await Installment.find({
    dueDate: { $lt: today },
    status: { $in: ["PENDING", "PARTIAL", "OVERDUE"] },
    outstandingAmountCents: { $gt: 0 },
  })
    .select(INSTALLMENT_FIELDS)
    .populate("loan", LOAN_FIELDS)
    .populate("customer", CUSTOMER_FIELDS)
    .sort({ dueDate: 1, loan: 1, installmentNumber: 1 });

  res.status(200).json({
    status: "ok",
    date: today,
    installments: installments.map((item) => serializeInstallment(item, today)),
  });
});

const getCustomerInstallments = withInstallmentErrors(async (req, res) => {
  const customer = await Customer.findById(req.params.customerId)
    .select(CUSTOMER_FIELDS);
  if (!customer) {
    throw new ApiError(404, "Customer not found.");
  }
  const today = await loadShopToday();
  const installments = await Installment.find({ customer: customer._id })
    .select(INSTALLMENT_FIELDS)
    .populate("loan", LOAN_FIELDS)
    .populate("customer", CUSTOMER_FIELDS)
    .sort({ dueDate: 1, loan: 1, installmentNumber: 1 });

  res.status(200).json({
    status: "ok",
    customer: serializeReference(customer, ["fullName", "nic"]),
    installments: installments.map((item) => serializeInstallment(item, today)),
  });
});

module.exports = {
  getCustomerInstallments,
  getLoanInstallments,
  getOverdueInstallments,
  getTodayInstallments,
};
