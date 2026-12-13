const { createHash } = require("node:crypto");
const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const NotificationOutbox = require("../models/NotificationOutbox");
const Payment = require("../models/Payment");
const ShopSettings = require("../models/ShopSettings");
const emailService = require("./emailService");
const pdfService = require("./pdfService");

const enqueueLoanApproval = async (loan, session) => {
  return NotificationOutbox.findOneAndUpdate(
    { dedupeKey: `loan-approved:${loan._id}` },
    {
      $setOnInsert: {
        dedupeKey: `loan-approved:${loan._id}`,
        type: "LOAN_APPROVED",
        loan: loan._id,
        customer: loan.customer._id || loan.customer,
        status: "PENDING",
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session },
  );
};

const enqueuePayment = async (payment, session) => {
  const notification = await NotificationOutbox.findOneAndUpdate(
    { dedupeKey: `payment-recorded:${payment._id}` },
    {
      $setOnInsert: {
        dedupeKey: `payment-recorded:${payment._id}`,
        type: "PAYMENT_RECORDED",
        payment: payment._id,
        loan: payment.loan,
        customer: payment.customer,
        status: "PENDING",
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session },
  );
  return notification;
};

const safeFailureReason = (error) => {
  if (error?.statusCode === 503) {
    return "SMTP is not configured. Add the required SMTP settings and retry.";
  }
  if (error?.code && /^[A-Z0-9_]{2,40}$/i.test(String(error.code))) {
    return `Email transport error (${String(error.code)}).`;
  }
  if (Number.isInteger(error?.responseCode)) {
    return `Email provider rejected the message (SMTP ${error.responseCode}).`;
  }
  return error?.message === "Customer email is missing."
    ? error.message
    : error?.message === "Customer email is not verified."
      ? error.message
    : "Email delivery failed. Check the email configuration and retry.";
};

const loadEmail = async (notification, customer) => {
  const settings = await ShopSettings.findById("shop");
  if (notification.type === "LOAN_APPROVED") {
    const loan = await Loan.findById(notification.loan);
    if (!loan) throw new Error("Approved loan record is unavailable.");
    const installments = await Installment.find({ loan: loan._id })
      .select("installmentNumber dueDate scheduledAmountCents")
      .sort({ dueDate: 1, installmentNumber: 1 });
    const attachment = await pdfService.renderLoanAgreement({
      loan,
      customer,
      installments,
      settings,
    });
    return {
      subject: "Your Dilshan Jewelers loan has been approved",
      text: [
        `Hello ${customer.fullName},`,
        "Your loan has been approved.",
        `Principal: ${pdfService.formatLkr(loan.principalCents)}`,
        `Applied monthly interest rate: ${(loan.interestRateBps / 100).toFixed(2)}%`,
        `Duration: ${loan.durationMonths} months`,
        `Total repayment: ${pdfService.formatLkr(loan.totalRepaymentCents)}`,
        `Installments: ${installments.length} scheduled collection days.`,
      ].join("\n"),
      attachment: {
        filename: `loan-agreement-${loan._id}.pdf`,
        content: attachment,
      },
    };
  }

  const payment = await Payment.findById(notification.payment)
    .populate("loan", "_id")
    .populate("collector", "name")
    .populate("createdBy", "name");
  if (!payment) throw new Error("Payment record is unavailable.");
  const loan = await Loan.findById(payment.loan?._id || payment.loan);
  if (!loan) throw new Error("Payment loan record is unavailable.");
  const attachment = await pdfService.renderPaymentReceipt({
    payment,
    loan,
    customer,
    collector: payment.collector,
    settings,
  });
  const allocationSummary = payment.allocations
    .map(
      (allocation) =>
        `Installment #${allocation.installmentNumber}: ${pdfService.formatLkr(allocation.amountCents)}`,
    )
    .join("\n");
  return {
    subject: "Your Dilshan Jewelers payment receipt",
    text: [
      `Hello ${customer.fullName},`,
      `Payment reference: ${payment.paymentReference}`,
      `Amount paid: ${pdfService.formatLkr(payment.amountCents)}`,
      `Payment date: ${payment.paymentDate}`,
      `Remaining balance: ${pdfService.formatLkr(payment.remainingLoanBalanceCents)}`,
      "Installment allocation:",
      allocationSummary,
    ].join("\n"),
    attachment: {
      filename: `payment-receipt-${payment.paymentReference}.pdf`,
      content: attachment,
    },
  };
};

const dispatchNotification = async (id) => {
  const now = new Date();
  const notification = await NotificationOutbox.findOneAndUpdate(
    {
      _id: id,
      $or: [
        { status: { $in: ["PENDING", "FAILED"] } },
        { status: "PROCESSING", leaseExpiresAt: { $lt: now } },
      ],
    },
    {
      $set: {
        status: "PROCESSING",
        leaseExpiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        lastFailureReason: null,
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after" },
  );

  if (!notification) {
    const current = await NotificationOutbox.findById(id).select(
      "status attempts lastFailureReason sentAt",
    );
    return current;
  }

  try {
    const customer = await Customer.findById(notification.customer).select(
      "_id fullName phone email emailVerified",
    );
    if (!customer?.email?.trim()) {
      throw new Error("Customer email is missing.");
    }
    if (!customer.emailVerified) {
      throw new Error("Customer email is not verified.");
    }
    const message = await loadEmail(notification, customer);
    const messageId = `${createHash("sha256")
      .update(notification.dedupeKey)
      .digest("hex")}@dilshan-jewelers.local`;
    await emailService.sendEmail({
      to: customer.email.trim(),
      subject: message.subject,
      text: message.text,
      messageId,
      attachments: [message.attachment],
    });
    return await NotificationOutbox.findOneAndUpdate(
      { _id: notification._id, status: "PROCESSING" },
      {
        $set: {
          status: "SENT",
          recipientEmail: customer.email.trim().toLowerCase(),
          sentAt: new Date(),
          leaseExpiresAt: null,
          lastFailureReason: null,
        },
      },
      { returnDocument: "after" },
    );
  } catch (error) {
    const failed = await NotificationOutbox.findOneAndUpdate(
      { _id: notification._id, status: "PROCESSING" },
      {
        $set: {
          status: "FAILED",
          leaseExpiresAt: null,
          lastFailureReason: safeFailureReason(error),
        },
      },
      { returnDocument: "after" },
    );
    return failed || NotificationOutbox.findById(notification._id);
  }
};

module.exports = {
  dispatchNotification,
  enqueueLoanApproval,
  enqueuePayment,
};
