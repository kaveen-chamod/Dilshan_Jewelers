const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const pdfService = require("../services/pdfService");

const agreementData = () => ({
  loan: {
    _id: new mongoose.Types.ObjectId(),
    principalCents: 50000,
    interestRateBps: 700,
    interestCents: 10500,
    totalRepaymentCents: 60500,
    durationMonths: 3,
    decidedAt: new Date("2026-03-01T10:00:00.000Z"),
  },
  customer: {
    fullName: "Asha Perera",
    nic: "200001234V",
    phone: "+94770000000",
  },
  installments: [
    { installmentNumber: 1, dueDate: "2026-03-02", scheduledAmountCents: 30250 },
    { installmentNumber: 2, dueDate: "2026-03-03", scheduledAmountCents: 30250 },
  ],
  settings: { businessName: "Dilshan Jewelers", timezone: "Asia/Colombo" },
});

test("formats LKR from integer cents and rejects unsafe values", () => {
  assert.equal(pdfService.formatLkr(123456), "LKR 1,234.56");
  assert.throws(() => pdfService.formatLkr(1.5), /safe integer cents/);
});

test("renders loan agreements from the saved loan snapshot and schedule", async () => {
  const pdf = await pdfService.renderLoanAgreement(agreementData());
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.ok(pdf.length > 1000);
});

test("renders receipts from saved allocations, including partial balances", async () => {
  const pdf = await pdfService.renderPaymentReceipt({
    payment: {
      paymentReference: "DJ-PAY-UNIQUE-1",
      paymentDate: "2026-03-02",
      paymentMethod: "CASH",
      amountCents: 3000,
      remainingLoanBalanceCents: 57500,
      allocations: [
        {
          installmentNumber: 1,
          dueDate: "2026-03-02",
          amountCents: 3000,
          statusAfter: "PARTIAL",
        },
      ],
      createdBy: { name: "Admin" },
    },
    loan: { _id: new mongoose.Types.ObjectId() },
    customer: { fullName: "Asha Perera", phone: "+94770000000" },
    collector: null,
    settings: { businessName: "Dilshan Jewelers" },
  });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.ok(pdf.length > 1000);
});

test("renders report PDFs and payment references are indexed uniquely", async () => {
  const pdf = await pdfService.renderReportPdf({
    title: "Daily Collection Report",
    columns: [{ key: "amount", label: "Amount" }],
    rows: [{ amount: "LKR 30.00" }],
  });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.equal(Payment.schema.path("paymentReference").options.unique, true);
});
