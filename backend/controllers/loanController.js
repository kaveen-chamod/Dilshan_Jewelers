const { matchedData } = require("express-validator");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Loan = require("../models/Loan");
const ApiError = require("../utils/ApiError");
const {
  calculateLoanAmounts,
  parsePrincipalCents,
} = require("../services/loanCalculations");
const loanSettingsService = require("../services/loanSettings");
const { createInstallmentSchedule } = require("../services/installmentSchedule");
const notificationService = require("../services/notificationService");
const { getLoanInstallments } = require("./installmentController");

const LOAN_FIELDS =
  "customer principalCents interestRateBps interestCents totalRepaymentCents durationMonths status appliedAt createdAt decidedAt";
const CUSTOMER_FIELDS = "_id fullName nic";

const serializeLoan = (loan) => {
  const customer = loan.customer;
  return {
    id: loan._id.toString(),
    customer: {
      id: customer._id.toString(),
      fullName: customer.fullName,
      nic: customer.nic,
    },
    principalCents: loan.principalCents,
    interestCents: loan.interestCents,
    totalRepaymentCents: loan.totalRepaymentCents,
    durationMonths: loan.durationMonths,
    interestRateBps: loan.interestRateBps,
    status: loan.status,
    createdAt: loan.createdAt,
    appliedAt: loan.appliedAt,
    decidedAt: loan.decidedAt || null,
  };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const safeLoanError = (error) => {
  if (error instanceof ApiError) {
    return error;
  }

  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Loan details are invalid.");
  }

  if (error?.message === "Loan amount is outside the supported range.") {
    return new ApiError(400, "Loan amount is outside the supported range.");
  }

  return new Error("Loan data operation failed.");
};

const withLoanErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeLoanError(error));
  }
};

const listLoans = withLoanErrors(async (req, res) => {
  const { search = "", status = "all", page = 1, limit = 10 } = matchedData(
    req,
    { locations: ["query"] },
  );
  const filter = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    const matchingCustomers = await Customer.find({
      $or: [{ fullName: expression }, { nic: expression }],
    }).select("_id");
    filter.customer = { $in: matchingCustomers.map(({ _id }) => _id) };

    if (/^[a-f\d]{24}$/i.test(search)) {
      filter.$or = [
        { _id: search },
        { customer: { $in: matchingCustomers.map(({ _id }) => _id) } },
      ];
      delete filter.customer;
    }
  }

  const offset = (page - 1) * limit;
  const [loans, totalCount] = await Promise.all([
    Loan.find(filter)
      .select(LOAN_FIELDS)
      .populate("customer", CUSTOMER_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(offset)
      .limit(limit),
    Loan.countDocuments(filter),
  ]);

  res.status(200).json({
    status: "ok",
    loans: loans.map(serializeLoan),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

const getLoan = withLoanErrors(async (req, res) => {
  const loan = await Loan.findById(req.params.id)
    .select(LOAN_FIELDS)
    .populate("customer", CUSTOMER_FIELDS);

  if (!loan) {
    throw new ApiError(404, "Loan not found.");
  }

  res.status(200).json({ status: "ok", loan: serializeLoan(loan) });
});

const createLoan = withLoanErrors(async (req, res) => {
  const loanData = matchedData(req, { locations: ["body"] });
  const interestRateBps =
    loanData.interestRateBps ??
    (await loanSettingsService.getOrCreateLoanSettings()).defaultInterestRateBps;
  const customer = await Customer.findOne({
    _id: loanData.customerId,
    isActive: true,
  }).select("_id");

  if (!customer) {
    throw new ApiError(404, "Active customer not found.");
  }

  const principalCents = parsePrincipalCents(loanData.principal);
  const loan = await Loan.create({
    customer: customer._id,
    principalCents,
    ...calculateLoanAmounts(
      principalCents,
      loanData.durationMonths,
      interestRateBps,
    ),
    durationMonths: loanData.durationMonths,
    status: "PENDING",
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await loan.populate("customer", CUSTOMER_FIELDS);

  res.status(201).json({ status: "ok", loan: serializeLoan(loan) });
});

const decideLoan = (status) =>
  withLoanErrors(async (req, res) => {
    const decisionAt = new Date();
    if (status === "APPROVED") {
      const session = await mongoose.startSession();
      let loan;
      let notificationId;
      try {
        await session.withTransaction(async () => {
          loan = await Loan.findOneAndUpdate(
            { _id: req.params.id, status: "PENDING" },
            {
              $set: {
                status,
                decidedAt: decisionAt,
                decidedBy: req.user._id,
                updatedBy: req.user._id,
              },
            },
            { returnDocument: "after", runValidators: true, session },
          ).populate("customer", CUSTOMER_FIELDS);

          if (!loan) {
            const existingLoan = await Loan.findById(req.params.id)
              .select("status")
              .session(session);
            if (!existingLoan) {
              throw new ApiError(404, "Loan not found.");
            }
            throw new ApiError(409, "Only pending loans can be decided.");
          }

          await createInstallmentSchedule(loan, session);
          const notification = await notificationService.enqueueLoanApproval(
            loan,
            session,
          );
          notificationId = notification._id;
        });
      } catch (error) {
        if (
          error?.code === 20 ||
          /Transaction numbers are only allowed on a replica set member or mongos/i.test(
            error?.message || "",
          )
        ) {
          throw new ApiError(
            503,
            "MongoDB transactions are required to approve loans with installment schedules.",
          );
        }
        throw error;
      } finally {
        await session.endSession();
      }

      let notification = null;
      try {
        notification = await notificationService.dispatchNotification(
          notificationId,
        );
      } catch {
        console.error("Loan approval email remains queued for retry.");
      }
      res.status(200).json({
        status: "ok",
        loan: serializeLoan(loan),
        notification: notification
          ? {
              status: notification.status,
              lastFailureReason: notification.lastFailureReason,
            }
          : { status: "PENDING" },
      });
      return;
    }

    const loan = await Loan.findOneAndUpdate(
      { _id: req.params.id, status: "PENDING" },
      {
        $set: {
          status,
          decidedAt: decisionAt,
          decidedBy: req.user._id,
          updatedBy: req.user._id,
        },
      },
      { returnDocument: "after", runValidators: true },
    ).populate("customer", CUSTOMER_FIELDS);

    if (!loan) {
      const existingLoan = await Loan.findById(req.params.id).select("status");
      if (!existingLoan) {
        throw new ApiError(404, "Loan not found.");
      }

      throw new ApiError(409, "Only pending loans can be decided.");
    }

    res.status(200).json({ status: "ok", loan: serializeLoan(loan) });
  });

module.exports = {
  createLoan,
  decideLoan,
  getLoan,
  getLoanInstallments,
  listLoans,
};
