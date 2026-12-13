const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const sinon = require("sinon");
const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const NotificationOutbox = require("../models/NotificationOutbox");
const Payment = require("../models/Payment");
const ShopSettings = require("../models/ShopSettings");
const emailService = require("../services/emailService");
const notificationService = require("../services/notificationService");
const pdfService = require("../services/pdfService");

const queryFor = (value) => {
  const query = {
    select: sinon.stub(),
    populate: sinon.stub(),
    sort: sinon.stub(),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  for (const method of ["select", "populate", "sort"]) {
    query[method].returns(query);
  }
  return query;
};

const makePayment = () => ({
  _id: new mongoose.Types.ObjectId(),
  paymentReference: "DJ-PAY-RECEIPT-1",
  loan: new mongoose.Types.ObjectId(),
  customer: new mongoose.Types.ObjectId(),
  collector: { name: "Collector" },
  createdBy: { name: "Collector" },
  amountCents: 3000,
  paymentDate: "2026-03-10",
  paymentMethod: "CASH",
  remainingLoanBalanceCents: 27000,
  allocations: [
    {
      installmentNumber: 1,
      dueDate: "2026-03-10",
      amountCents: 3000,
      statusAfter: "PARTIAL",
    },
  ],
});

const notification = (type = "PAYMENT_RECORDED") => ({
  _id: new mongoose.Types.ObjectId(),
  dedupeKey: `${type.toLowerCase()}:idempotency-test`,
  type,
  payment: new mongoose.Types.ObjectId(),
  loan: new mongoose.Types.ObjectId(),
  customer: new mongoose.Types.ObjectId(),
  status: "PROCESSING",
});

test.afterEach(() => sinon.restore());

test("enqueues payment email in the same transaction with a stable deduplication key", async () => {
  const saved = notification();
  const upsert = sinon.stub(NotificationOutbox, "findOneAndUpdate").resolves(saved);
  const session = { id: "transaction" };
  const payment = makePayment();

  const result = await notificationService.enqueuePayment(payment, session);

  assert.equal(result, saved);
  assert.equal(upsert.firstCall.args[0].dedupeKey, `payment-recorded:${payment._id}`);
  assert.equal(upsert.firstCall.args[2].session, session);
});

test("sends a saved payment receipt once and keeps retries idempotent", async () => {
  const outbox = notification();
  const customer = {
    _id: outbox.customer,
    fullName: "Asha Perera",
    phone: "+94770000000",
    email: "asha@example.com",
    emailVerified: true,
  };
  const payment = makePayment();
  const sent = { ...outbox, status: "SENT", sentAt: new Date(), attempts: 1 };
  const update = sinon
    .stub(NotificationOutbox, "findOneAndUpdate")
    .onCall(0)
    .resolves(outbox)
    .onCall(1)
    .resolves(sent)
    .onCall(2)
    .resolves(null);
  sinon.stub(NotificationOutbox, "findById").returns(queryFor(sent));
  sinon.stub(Customer, "findById").returns({
    select: () => Promise.resolve(customer),
  });
  sinon.stub(Payment, "findById").returns(queryFor(payment));
  sinon.stub(Loan, "findById").resolves({ _id: payment.loan });
  sinon.stub(ShopSettings, "findById").resolves({ businessName: "Dilshan Jewelers" });
  sinon.stub(pdfService, "renderPaymentReceipt").resolves(Buffer.from("%PDF-receipt"));
  const sendEmail = sinon.stub(emailService, "sendEmail").resolves();

  const first = await notificationService.dispatchNotification(outbox._id);
  const retry = await notificationService.dispatchNotification(outbox._id);

  assert.equal(first.status, "SENT");
  assert.equal(retry.status, "SENT");
  assert.equal(sendEmail.calledOnce, true);
  assert.equal(sendEmail.firstCall.args[0].to, customer.email);
  assert.match(sendEmail.firstCall.args[0].messageId, /@dilshan-jewelers\.local$/);
  assert.equal(sendEmail.firstCall.args[0].attachments[0].filename, "payment-receipt-DJ-PAY-RECEIPT-1.pdf");
  assert.equal(update.callCount, 3);
});

test("does not send to unverified customer email and records a safe failure", async () => {
  const outbox = notification();
  const failed = {
    ...outbox,
    status: "FAILED",
    lastFailureReason: "Customer email is not verified.",
  };
  sinon
    .stub(NotificationOutbox, "findOneAndUpdate")
    .onCall(0)
    .resolves(outbox)
    .onCall(1)
    .resolves(failed);
  sinon.stub(Customer, "findById").returns({
    select: () =>
      Promise.resolve({
        _id: outbox.customer,
        fullName: "Asha Perera",
        email: "unverified@example.com",
        emailVerified: false,
      }),
  });
  const sendEmail = sinon.stub(emailService, "sendEmail");

  const result = await notificationService.dispatchNotification(outbox._id);

  assert.equal(result.status, "FAILED");
  assert.equal(result.lastFailureReason, "Customer email is not verified.");
  assert.equal(sendEmail.called, false);
});

test("stores SMTP-unconfigured status without affecting a committed notification", async () => {
  const env = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURE",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_PASSWORD",
    "EMAIL_FROM",
  ];
  const previous = Object.fromEntries(env.map((key) => [key, process.env[key]]));
  for (const key of env) delete process.env[key];
  const outbox = notification();
  const failed = {
    ...outbox,
    status: "FAILED",
    lastFailureReason: "SMTP is not configured. Add the required SMTP settings and retry.",
  };
  sinon
    .stub(NotificationOutbox, "findOneAndUpdate")
    .onCall(0)
    .resolves(outbox)
    .onCall(1)
    .resolves(failed);
  sinon.stub(Customer, "findById").returns({
    select: () =>
      Promise.resolve({
        _id: outbox.customer,
        fullName: "Asha Perera",
        email: "asha@example.com",
        emailVerified: true,
      }),
  });
  const payment = makePayment();
  sinon.stub(Payment, "findById").returns(queryFor(payment));
  sinon.stub(Loan, "findById").resolves({ _id: payment.loan });
  sinon.stub(ShopSettings, "findById").resolves(null);
  sinon.stub(pdfService, "renderPaymentReceipt").resolves(Buffer.from("%PDF"));

  try {
    const result = await notificationService.dispatchNotification(outbox._id);
    assert.equal(result.status, "FAILED");
    assert.match(result.lastFailureReason, /SMTP is not configured/);
  } finally {
    for (const key of env) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("sends loan approval notice with the saved schedule as a PDF attachment", async () => {
  const outbox = notification("LOAN_APPROVED");
  const loan = {
    _id: outbox.loan,
    principalCents: 50000,
    interestRateBps: 700,
    durationMonths: 3,
    totalRepaymentCents: 60500,
  };
  const customer = {
    _id: outbox.customer,
    fullName: "Asha Perera",
    phone: "+94770000000",
    email: "asha@example.com",
    emailVerified: true,
  };
  const sent = { ...outbox, status: "SENT", attempts: 1 };
  sinon
    .stub(NotificationOutbox, "findOneAndUpdate")
    .onCall(0)
    .resolves(outbox)
    .onCall(1)
    .resolves(sent);
  sinon.stub(Customer, "findById").returns({
    select: () => Promise.resolve(customer),
  });
  sinon.stub(Loan, "findById").resolves(loan);
  sinon.stub(Installment, "find").returns(queryFor([
    { installmentNumber: 1, dueDate: "2026-03-10", scheduledAmountCents: 60500 },
  ]));
  sinon.stub(ShopSettings, "findById").resolves({ businessName: "Dilshan Jewelers" });
  const render = sinon.stub(pdfService, "renderLoanAgreement").resolves(Buffer.from("%PDF-agreement"));
  const sendEmail = sinon.stub(emailService, "sendEmail").resolves();

  const result = await notificationService.dispatchNotification(outbox._id);

  assert.equal(result.status, "SENT");
  assert.equal(render.calledOnce, true);
  assert.equal(sendEmail.firstCall.args[0].to, customer.email);
  assert.match(sendEmail.firstCall.args[0].subject, /loan has been approved/);
  assert.equal(sendEmail.firstCall.args[0].attachments[0].filename, `loan-agreement-${loan._id}.pdf`);
});
