const Installment = require("../models/Installment");
const ApiError = require("../utils/ApiError");
const {
  addMonthsToDate,
  dateKey,
  findNextWorkingDay,
} = require("./shopCalendar");
const shopSettingsService = require("./shopSettings");

const buildInstallments = (loan, settings) => {
  if (!Array.isArray(settings?.workingDays) || settings.workingDays.length === 0) {
    throw new ApiError(
      400,
      "Configure at least one shop working day before approving a loan.",
    );
  }
  if (!(loan.decidedAt instanceof Date) || Number.isNaN(loan.decidedAt.getTime())) {
    throw new ApiError(400, "An approval date is required to generate installments.");
  }
  if (
    !Number.isSafeInteger(loan.totalRepaymentCents) ||
    loan.totalRepaymentCents <= 0 ||
    !Number.isSafeInteger(loan.durationMonths) ||
    ![3, 6, 12].includes(loan.durationMonths)
  ) {
    throw new ApiError(400, "Approved loan terms are invalid for schedule generation.");
  }

  const approvalDate = dateKey(loan.decidedAt, settings);
  const maturityDate = addMonthsToDate(
    approvalDate,
    loan.durationMonths,
    settings,
  );
  const dueDates = [];
  let dueDate = findNextWorkingDay(approvalDate, settings);

  while (dueDate <= maturityDate) {
    dueDates.push(dueDate);
    if (dueDate === maturityDate) {
      break;
    }
    dueDate = findNextWorkingDay(dueDate, settings);
  }

  if (dueDates.length === 0) {
    throw new ApiError(
      400,
      "No configured collection days fall within this loan term.",
    );
  }

  const total = BigInt(loan.totalRepaymentCents);
  const count = BigInt(dueDates.length);
  if (total < count) {
    throw new ApiError(
      400,
      "Repayment amount is too small to create a positive installment for each collection day.",
    );
  }
  const regularAmount = total / count;
  const finalAmount = regularAmount + (total % count);
  const customerId = loan.customer?._id || loan.customer;

  return dueDates.map((date, index) => {
    const scheduledAmountCents = Number(
      index === dueDates.length - 1 ? finalAmount : regularAmount,
    );
    return {
      loan: loan._id,
      customer: customerId,
      installmentNumber: index + 1,
      dueDate: date,
      scheduledAmountCents,
      paidAmountCents: 0,
      outstandingAmountCents: scheduledAmountCents,
      status: "PENDING",
    };
  });
};

const createInstallmentSchedule = async (loan, session) => {
  const settings = await shopSettingsService.getOrCreateShopSettings({ session });
  const existingSchedule = await Installment.exists({ loan: loan._id }).session(
    session,
  );
  if (existingSchedule) {
    throw new ApiError(409, "An installment schedule already exists for this loan.");
  }

  const installments = buildInstallments(loan, settings);
  return Installment.insertMany(installments, { session, ordered: true });
};

module.exports = { buildInstallments, createInstallmentSchedule };
