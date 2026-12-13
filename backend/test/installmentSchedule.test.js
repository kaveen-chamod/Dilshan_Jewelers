const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const test = require("node:test");
const mongoose = require("mongoose");
const sinon = require("sinon");

process.env.JWT_SECRET = randomBytes(48).toString("hex");

const Installment = require("../models/Installment");
const shopSettingsService = require("../services/shopSettings");
const {
  buildInstallments,
  createInstallmentSchedule,
} = require("../services/installmentSchedule");
const ApiError = require("../utils/ApiError");
const { isHoliday, isWorkingDay } = require("../services/shopCalendar");

const makeLoan = (durationMonths, overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  customer: new mongoose.Types.ObjectId(),
  durationMonths,
  totalRepaymentCents: 10003,
  decidedAt: new Date("2025-01-03T08:00:00.000Z"),
  ...overrides,
});

const allDaysSettings = {
  workingDays: [
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
    "SUNDAY",
  ],
  holidays: [],
  timezone: "UTC",
};

test("generates schedules across 3-, 6-, and 12-month terms with exact integer-cent totals", () => {
  for (const durationMonths of [3, 6, 12]) {
    const installments = buildInstallments(
      makeLoan(durationMonths),
      allDaysSettings,
    );
    const total = installments.reduce(
      (sum, installment) => sum + BigInt(installment.scheduledAmountCents),
      0n,
    );

    assert.ok(installments.length > 0);
    assert.equal(total, 10003n);
    const regularAmount = 10003n / BigInt(installments.length);
    assert.equal(
      BigInt(installments.at(-1).scheduledAmountCents),
      10003n - regularAmount * BigInt(installments.length - 1),
    );
    assert.deepEqual(
      installments.map(({ installmentNumber }) => installmentNumber),
      installments.map((_, index) => index + 1),
    );
  }
});

test("uses only configured working days and skips holidays", () => {
  const settings = {
    workingDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
    holidays: [{ date: "2025-01-06", name: "Shop holiday" }],
    timezone: "UTC",
  };
  const installments = buildInstallments(makeLoan(3), settings);

  assert.equal(installments[0].dueDate, "2025-01-07");
  assert.ok(
    installments.every((installment) => isWorkingDay(installment.dueDate, settings)),
  );
  assert.equal(installments.some((installment) => isHoliday(installment.dueDate, settings)), false);
  assert.equal(installments.some((installment) => installment.dueDate === "2025-01-06"), false);
});

test("rejects approvals without configured collection days", () => {
  assert.throws(
    () => buildInstallments(makeLoan(3), { ...allDaysSettings, workingDays: [] }),
    (error) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      /Configure at least one shop working day/.test(error.message),
  );
});

test("rejects a repayment too small to fund every scheduled collection day", () => {
  assert.throws(
    () =>
      buildInstallments(
        makeLoan(3, { totalRepaymentCents: 1 }),
        allDaysSettings,
      ),
    (error) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      /too small to create a positive installment/.test(error.message),
  );
});

test("includes the term anniversary across year boundaries and leap years", () => {
  const settings = allDaysSettings;
  const acrossYear = buildInstallments(
    makeLoan(3, { decidedAt: new Date("2025-12-31T12:00:00.000Z") }),
    settings,
  );
  const leapYear = buildInstallments(
    makeLoan(3, { decidedAt: new Date("2023-11-30T12:00:00.000Z") }),
    settings,
  );

  assert.equal(acrossYear.at(-1).dueDate, "2026-03-31");
  assert.equal(leapYear.at(-1).dueDate, "2024-02-29");
});

test("uses the shop timezone to determine the approval date", () => {
  const installments = buildInstallments(
    makeLoan(3, { decidedAt: new Date("2025-01-03T20:00:00.000Z") }),
    { ...allDaysSettings, timezone: "Asia/Colombo" },
  );

  assert.equal(installments[0].dueDate, "2025-01-05");
});

test("does not insert a second schedule when a loan already has installments", async () => {
  const session = {};
  const settingsStub = sinon
    .stub(shopSettingsService, "getOrCreateShopSettings")
    .resolves(allDaysSettings);
  const existsQuery = { session: sinon.stub().resolves({ _id: new mongoose.Types.ObjectId() }) };
  const existsStub = sinon.stub(Installment, "exists").returns(existsQuery);
  const insertStub = sinon.stub(Installment, "insertMany");
  const loan = makeLoan(3);

  try {
    await assert.rejects(
      createInstallmentSchedule(loan, session),
      (error) => error instanceof ApiError && error.statusCode === 409,
    );
    assert.equal(
      existsStub.firstCall.args[0].loan.toString(),
      loan._id.toString(),
    );
    assert.equal(existsQuery.session.calledOnceWithExactly(session), true);
    assert.equal(insertStub.called, false);
  } finally {
    sinon.restore();
  }
});

test("installment schema has unique per-loan number and date indexes", () => {
  const indexes = Installment.schema.indexes();
  assert.ok(indexes.some(([keys, options]) =>
    keys.loan === 1 && keys.installmentNumber === 1 && options.unique === true,
  ));
  assert.ok(indexes.some(([keys, options]) =>
    keys.loan === 1 && keys.dueDate === 1 && options.unique === true,
  ));
});
