const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const ApiError = require("../utils/ApiError");
const notificationService = require("./notificationService");

const isDuplicateKeyError = (error) => error?.code === 11000;
const isTransactionUnsupported = (error) =>
  error?.code === 20 ||
  /Transaction numbers are only allowed on a replica set member or mongos/i.test(
    error?.message || "",
  );

const normalizeOptional = (value) => value?.trim() || null;

const samePaymentRequest = (payment, input, createdBy) =>
  String(payment.loan?._id || payment.loan) === input.loanId &&
  String(payment.createdBy?._id || payment.createdBy) === String(createdBy) &&
  payment.amountCents === input.amountCents &&
  payment.paymentDate === input.paymentDate &&
  payment.paymentMethod === input.paymentMethod &&
  normalizeOptional(payment.referenceNumber) === input.referenceNumber &&
  normalizeOptional(payment.notes) === input.notes;

const loadReferences = async (payment, session) => {
  const loan = await Loan.findById(payment.loan).session(session);
  const customer = await Customer.findById(payment.customer).session(session);
  return { payment, loan, customer, replayed: true };
};

const lockCollectorAssignment = async (customerId, collectorId, session) => {
  const result = await Customer.updateOne(
    {
      _id: customerId,
      assignedCollector: collectorId,
      isActive: true,
    },
    { $inc: { assignmentVersion: 1 } },
    { session },
  );
  if (result.matchedCount !== 1) {
    throw new ApiError(
      403,
      "You can only collect payments for your active assigned customers.",
    );
  }
};

const allocatePayment = async ({ loan, amountCents, session }) => {
  const installments = await Installment.find({
    loan: loan._id,
    outstandingAmountCents: { $gt: 0 },
    status: { $in: ["PENDING", "PARTIAL", "OVERDUE"] },
  })
    .session(session)
    .sort({ dueDate: 1, installmentNumber: 1 });
  const outstandingTotal = installments.reduce(
    (total, installment) => total + BigInt(installment.outstandingAmountCents),
    0n,
  );
  const paymentTotal = BigInt(amountCents);

  if (outstandingTotal === 0n) {
    throw new ApiError(409, "No outstanding installments remain for this loan.");
  }
  if (paymentTotal > outstandingTotal) {
    throw new ApiError(409, "Payment exceeds the loan's remaining balance.");
  }

  let unallocated = paymentTotal;
  const allocations = [];
  for (const installment of installments) {
    if (unallocated === 0n) {
      break;
    }

    const outstandingBefore = BigInt(installment.outstandingAmountCents);
    const paidBefore = BigInt(installment.paidAmountCents);
    const allocation = unallocated < outstandingBefore
      ? unallocated
      : outstandingBefore;
    const outstandingAfter = outstandingBefore - allocation;
    const paidAfter = paidBefore + allocation;
    const statusAfter = outstandingAfter === 0n ? "PAID" : "PARTIAL";
    const allocationCents = Number(allocation);
    const outstandingAfterCents = Number(outstandingAfter);

    const updateResult = await Installment.updateOne(
      {
        _id: installment._id,
        loan: loan._id,
        paidAmountCents: installment.paidAmountCents,
        outstandingAmountCents: installment.outstandingAmountCents,
        status: installment.status,
      },
      {
        $set: {
          paidAmountCents: Number(paidAfter),
          outstandingAmountCents: outstandingAfterCents,
          status: statusAfter,
        },
      },
      { session, runValidators: true },
    );
    if (updateResult.matchedCount !== 1) {
      throw new ApiError(
        409,
        "Installment balances changed during payment allocation. Retry the payment.",
      );
    }

    allocations.push({
      installment: installment._id,
      installmentNumber: installment.installmentNumber,
      dueDate: installment.dueDate,
      amountCents: allocationCents,
      outstandingAfterCents,
      statusAfter,
    });
    unallocated -= allocation;
  }

  if (unallocated !== 0n) {
    throw new ApiError(409, "Payment could not be fully allocated.");
  }

  return {
    allocations,
    remainingLoanBalanceCents: Number(outstandingTotal - paymentTotal),
  };
};

const recordPayment = async (input, createdBy, actorRole = "admin") => {
  const session = await mongoose.startSession();
  let result;
  let notificationId = null;
  try {
    await session.withTransaction(async () => {
      const existingPayment = await Payment.findOne({
        idempotencyKey: input.idempotencyKey,
      }).session(session);
      if (existingPayment) {
        if (!samePaymentRequest(existingPayment, input, createdBy)) {
          throw new ApiError(
            409,
            "This idempotency key was already used for a different payment.",
          );
        }
        result = await loadReferences(existingPayment, session);
        if (actorRole === "collector") {
          if (!result.customer?.isActive) {
            throw new ApiError(
              403,
              "You can only collect payments for your active assigned customers.",
            );
          }
          await lockCollectorAssignment(
            result.customer._id,
            createdBy,
            session,
          );
        }
        return;
      }

      const loan = await Loan.findById(input.loanId).session(session);
      if (!loan) {
        throw new ApiError(404, "Loan not found.");
      }
      if (loan.status !== "APPROVED") {
        throw new ApiError(409, "Payments can only be recorded for approved loans.");
      }
      const customerId = loan.customer?._id || loan.customer;
      const customer = await Customer.findById(customerId).session(session);
      if (!customer || customer._id.toString() !== customerId.toString()) {
        throw new ApiError(409, "The loan's customer record is unavailable.");
      }
      if (actorRole === "collector") {
        if (!customer.isActive) {
          throw new ApiError(
            403,
            "You can only collect payments for your active assigned customers.",
          );
        }
        await lockCollectorAssignment(customer._id, createdBy, session);
      }

      const allocation = await allocatePayment({
        loan,
        amountCents: input.amountCents,
        session,
      });
      const [payment] = await Payment.create(
        [
          {
            paymentReference: `DJ-PAY-${randomUUID().toUpperCase()}`,
            loan: loan._id,
            customer: customer._id,
            collector: actorRole === "collector" ? createdBy : null,
            amountCents: input.amountCents,
            paymentDate: input.paymentDate,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber || undefined,
            notes: input.notes || undefined,
            allocations: allocation.allocations,
            remainingLoanBalanceCents: allocation.remainingLoanBalanceCents,
            createdBy,
            idempotencyKey: input.idempotencyKey,
          },
        ],
        { session },
      );
      const notification = await notificationService.enqueuePayment(
        payment,
        session,
      );
      notificationId = notification._id;
      result = { payment, loan, customer, replayed: false };
    });
    if (notificationId) {
      try {
        result.notification =
          await notificationService.dispatchNotification(notificationId);
      } catch {
        console.error("Payment confirmation email remains queued for retry.");
      }
    }
    return result;
  } catch (error) {
    if (isTransactionUnsupported(error)) {
      throw new ApiError(
        503,
        "MongoDB transactions are required to record payments.",
      );
    }
    if (isDuplicateKeyError(error)) {
      const existingPayment = await Payment.findOne({
        idempotencyKey: input.idempotencyKey,
      })
        .populate("loan", "_id totalRepaymentCents status")
        .populate("customer", "_id fullName nic");
      if (existingPayment) {
        if (!samePaymentRequest(existingPayment, input, createdBy)) {
          throw new ApiError(
            409,
            "This idempotency key was already used for a different payment.",
          );
        }
        if (actorRole === "collector") {
          const assignedCustomer = await Customer.findOne({
            _id: existingPayment.customer?._id || existingPayment.customer,
            assignedCollector: createdBy,
            isActive: true,
          });
          if (!assignedCustomer) {
            throw new ApiError(
              403,
              "You can only collect payments for your active assigned customers.",
            );
          }
        }
        return {
          payment: existingPayment,
          loan: existingPayment.loan,
          customer: existingPayment.customer,
          replayed: true,
        };
      }
      throw new ApiError(409, "A unique payment reference conflict occurred. Retry.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { recordPayment };
