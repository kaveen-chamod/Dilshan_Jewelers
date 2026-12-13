const mongoose = require("mongoose");
const { isValidDateOnly } = require("../utils/dateOnly");

const allocationSchema = new mongoose.Schema(
  {
    installment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Installment",
      required: true,
      immutable: true,
    },
    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    dueDate: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateOnly,
        message: "Allocation due date must be a valid YYYY-MM-DD date.",
      },
      immutable: true,
    },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    outstandingAfterCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    statusAfter: {
      type: String,
      enum: ["PARTIAL", "PAID"],
      required: true,
      immutable: true,
    },
  },
  { _id: false },
);

const paymentSchema = new mongoose.Schema(
  {
    paymentReference: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      minlength: 8,
      maxlength: 80,
    },
    loan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Loan",
      required: true,
      immutable: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      immutable: true,
    },
    collector: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    paymentDate: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateOnly,
        message: "Payment date must be a valid YYYY-MM-DD date.",
      },
      immutable: true,
    },
    paymentMethod: {
      type: String,
      enum: ["CASH", "BANK_TRANSFER", "CARD", "OTHER"],
      required: true,
      immutable: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      immutable: true,
    },
    allocations: {
      type: [allocationSchema],
      required: true,
      validate: [
        {
          validator: (allocations) => allocations.length > 0,
          message: "A payment must have at least one installment allocation.",
        },
        {
          validator: function allocationsEqualPayment(allocations) {
            if (!Number.isSafeInteger(this.amountCents) || !Array.isArray(allocations)) {
              return false;
            }
            if (
              allocations.some(
                (item) =>
                  !item.installment ||
                  !Number.isSafeInteger(item.amountCents) ||
                  item.amountCents <= 0,
              )
            ) {
              return false;
            }
            const installmentIds = allocations.map((item) =>
              item.installment.toString(),
            );
            const total = allocations.reduce(
              (sum, item) => sum + BigInt(item.amountCents),
              0n,
            );
            return (
              new Set(installmentIds).size === installmentIds.length &&
              total === BigInt(this.amountCents)
            );
          },
          message: "Payment allocations must uniquely equal the payment amount.",
        },
      ],
      immutable: true,
    },
    remainingLoanBalanceCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      minlength: 8,
      maxlength: 128,
    },
  },
  { timestamps: true },
);

paymentSchema.index({ loan: 1, paymentDate: -1, createdAt: -1 });
paymentSchema.index({ customer: 1, paymentDate: -1, createdAt: -1 });
paymentSchema.index({ paymentDate: -1, createdAt: -1 });

module.exports = mongoose.model("Payment", paymentSchema);
