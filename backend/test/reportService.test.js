const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const sinon = require("sinon");
const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const User = require("../models/User");
const reportService = require("../services/reportService");
const shopSettingsService = require("../services/shopSettings");
const { dateKey } = require("../services/shopCalendar");

const collectorId = new mongoose.Types.ObjectId();

test.afterEach(() => sinon.restore());

test("daily report sums saved payment records once and filters collection totals", async () => {
  const date = "2026-03-10";
  sinon
    .stub(shopSettingsService, "getOrCreateShopSettings")
    .resolves({ timezone: "Asia/Colombo" });
  sinon.stub(Payment, "aggregate").callsFake((pipeline) => {
    const group = pipeline.find((stage) => stage.$group).$group;
    const match = pipeline[0].$match;
    assert.deepEqual(match, {
      paymentDate: { $gte: date, $lte: date },
      collector: collectorId,
    });
    if (group._id === null) {
      return Promise.resolve([
        { amountCents: 15000, paymentCount: 2, customers: [1, 2] },
      ]);
    }
    if (group._id === "$paymentMethod") {
      return Promise.resolve([
        { _id: "CASH", amountCents: 15000, paymentCount: 2 },
      ]);
    }
    return Promise.resolve([
      { _id: collectorId, amountCents: 15000, paymentCount: 2 },
    ]);
  });
  sinon.stub(User, "find").returns({
    select: () => ({
      lean: () =>
        Promise.resolve([{ _id: collectorId, name: "Nimali Collector" }]),
    }),
  });
  sinon.stub(Installment, "aggregate").callsFake((pipeline) => {
    const dueDate = pipeline[0].$match.dueDate;
    return Promise.resolve([
      { amountCents: dueDate === date ? 2500 : 7000, installmentCount: 2 },
    ]);
  });

  const report = await reportService.getDailyReport({
    date,
    collectorId: collectorId.toString(),
  });

  assert.equal(report.amountCents, 15000);
  assert.equal(report.paymentCount, 2);
  assert.equal(report.customerCount, 2);
  assert.equal(report.outstandingScheduledAmountCents, 2500);
  assert.equal(report.overdueAmountCents, 7000);
  assert.equal(report.collectors[0].collectorName, "Nimali Collector");
});

test("monthly report groups actual receipts by date and does not sum allocations", async () => {
  const timezone = "Asia/Colombo";
  const currentDate = dateKey(new Date(), { timezone });
  const weeklyStartDate = new Date(`${currentDate}T00:00:00.000Z`);
  weeklyStartDate.setUTCDate(weeklyStartDate.getUTCDate() - 6);
  const weeklyStart = weeklyStartDate.toISOString().slice(0, 10);
  sinon
    .stub(shopSettingsService, "getOrCreateShopSettings")
    .resolves({ timezone });
  const paymentMatches = [];
  sinon.stub(Payment, "aggregate").callsFake((pipeline) => {
    const group = pipeline.find((stage) => stage.$group).$group;
    paymentMatches.push(pipeline[0].$match);
    if (group._id === null) {
      return Promise.resolve([
        { amountCents: 4000, paymentCount: 2, customers: [1] },
      ]);
    }
    if (group._id === "$paymentDate") {
      if (
        pipeline[0].$match.paymentDate.$gte === weeklyStart &&
        pipeline[0].$match.paymentDate.$lte === currentDate
      ) {
        return Promise.resolve([
          { _id: currentDate, amountCents: 3000, paymentCount: 1 },
        ]);
      }
      return Promise.resolve([
        { _id: "2026-03-01", amountCents: 1500, paymentCount: 1 },
        { _id: "2026-03-02", amountCents: 2500, paymentCount: 1 },
      ]);
    }
    return Promise.resolve([
      { _id: "CASH", amountCents: 4000, paymentCount: 2 },
    ]);
  });
  sinon.stub(User, "find").returns({
    select: () => ({ lean: () => Promise.resolve([]) }),
  });
  sinon.stub(Installment, "aggregate").resolves([
    { amountCents: 0, installmentCount: 0 },
  ]);

  const report = await reportService.getMonthlyReport({ month: "2026-03" });

  assert.equal(report.amountCents, 4000);
  assert.equal(report.date, currentDate);
  assert.equal(report.dailyBreakdown.length, 2);
  assert.deepEqual(report.weeklyBreakdown, [
    { date: currentDate, amountCents: 3000, paymentCount: 1 },
  ]);
  assert.ok(
    paymentMatches.some(
      (match) =>
        match.paymentDate?.$gte === weeklyStart &&
        match.paymentDate?.$lte === currentDate,
    ),
  );
  assert.equal(
    report.dailyBreakdown.reduce((sum, item) => sum + item.amountCents, 0),
    4000,
  );
  assert.equal(report.paymentMethods[0].amountCents, 4000);
});

test("loan report distinguishes principal, expected repayment, collection, and remaining balance", async () => {
  sinon
    .stub(shopSettingsService, "getOrCreateShopSettings")
    .resolves({ timezone: "Asia/Colombo" });
  const aggregate = sinon.stub(Loan, "aggregate").resolves([
    {
      totalLoans: 4,
      pendingApprovals: 1,
      approvedLoans: 2,
      rejectedLoans: 1,
      principalIssuedCents: 100000,
      expectedRepaymentCents: 110000,
      collectedCents: 50000,
      remainingBalanceCents: 60000,
    },
  ]);
  const report = await reportService.getLoanReport({
    loanStatus: "APPROVED",
    fromDate: "2026-03-10",
    toDate: "2026-03-10",
  });

  assert.equal(report.totalLoans, 4);
  assert.equal(report.principalIssuedCents, 100000);
  assert.equal(report.expectedRepaymentCents, 110000);
  assert.equal(report.collectedCents, 50000);
  assert.equal(report.remainingBalanceCents, 60000);
  const createdAtRange = aggregate.firstCall.args[0][0].$match.createdAt;
  assert.equal(createdAtRange.$gte.toISOString(), "2026-03-09T18:30:00.000Z");
  assert.equal(createdAtRange.$lt.toISOString(), "2026-03-10T18:30:00.000Z");
});

test("overdue report groups partial balances by customer and loan and paginates", async () => {
  sinon
    .stub(shopSettingsService, "getOrCreateShopSettings")
    .resolves({ timezone: "Asia/Colombo" });
  const aggregate = sinon.stub(Installment, "aggregate").resolves([
    {
      rows: [
        {
          customerId: new mongoose.Types.ObjectId(),
          customerName: "Asha Perera",
          customerPhone: "+94770000000",
          loanId: new mongoose.Types.ObjectId(),
          installmentCount: 2,
          overdueAmountCents: 3500,
          oldestOverdueDate: "2026-02-01",
          collectorId,
          collectorName: "Nimali Collector",
        },
      ],
      summary: [{ rowCount: 1, overdueAmountCents: 3500, installmentCount: 2 }],
    },
  ]);

  const report = await reportService.getOverdueReport({
    date: "2026-03-10",
    page: 1,
    limit: 25,
  });

  assert.equal(report.overdueAmountCents, 3500);
  assert.equal(report.installmentCount, 2);
  assert.equal(report.rows[0].customerName, "Asha Perera");
  assert.equal(report.rows[0].overdueAmountCents, 3500);
  const stages = aggregate.firstCall.args[0];
  assert.ok(stages.some((stage) => stage.$facet));
});
