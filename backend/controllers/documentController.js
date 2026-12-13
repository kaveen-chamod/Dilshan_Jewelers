const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const ShopSettings = require("../models/ShopSettings");
const ApiError = require("../utils/ApiError");
const {
  renderLoanAgreement,
  renderPaymentReceipt,
} = require("../services/pdfService");

const sendPdf = (res, filename, content) => {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store",
    "Content-Length": content.length,
  });
  res.status(200).send(content);
};

const getLoanAgreement = async (req, res) => {
  const loan = await Loan.findById(req.params.loanId).populate(
    "customer",
    "_id fullName nic phone",
  );
  if (!loan) throw new ApiError(404, "Loan not found.");
  if (loan.status !== "APPROVED") {
    throw new ApiError(409, "Only approved loans have an agreement.");
  }
  if (!loan.customer) throw new ApiError(404, "Loan customer not found.");
  if (req.user.role === "collector") {
    const assigned = await Customer.findOne({
      _id: loan.customer?._id || loan.customer,
      assignedCollector: req.user._id,
      isActive: true,
    }).select("_id");
    if (!assigned) throw new ApiError(404, "Loan not found.");
  }
  const [installments, settings] = await Promise.all([
    Installment.find({ loan: loan._id })
      .select("installmentNumber dueDate scheduledAmountCents")
      .sort({ dueDate: 1, installmentNumber: 1 }),
    ShopSettings.findById("shop"),
  ]);
  if (!installments.length) {
    throw new ApiError(409, "The approved loan has no saved installment schedule.");
  }
  const content = await renderLoanAgreement({
    loan,
    customer: loan.customer,
    installments,
    settings,
  });
  sendPdf(res, `loan-agreement-${loan._id}.pdf`, content);
};

const getPaymentReceipt = async (req, res) => {
  const payment = await Payment.findById(req.params.paymentId)
    .populate("loan", "_id totalRepaymentCents status")
    .populate("customer", "_id fullName phone")
    .populate("collector", "_id name")
    .populate("createdBy", "_id name role");
  if (!payment) throw new ApiError(404, "Payment not found.");
  if (!payment.loan || !payment.customer) {
    throw new ApiError(404, "Payment details are unavailable.");
  }
  if (req.user.role === "collector") {
    const isOwnPayment =
      String(payment.collector?._id || payment.collector) ===
      String(req.user._id);
    if (!isOwnPayment) throw new ApiError(404, "Payment not found.");
    const assigned = await Customer.findOne({
      _id: payment.customer?._id || payment.customer,
      assignedCollector: req.user._id,
      isActive: true,
    }).select("_id");
    if (!assigned) throw new ApiError(404, "Payment not found.");
  }
  const settings = await ShopSettings.findById("shop");
  const content = await renderPaymentReceipt({
    payment,
    loan: payment.loan,
    customer: payment.customer,
    collector: payment.collector,
    settings,
  });
  sendPdf(res, `payment-receipt-${payment.paymentReference}.pdf`, content);
};

module.exports = { getLoanAgreement, getPaymentReceipt };
