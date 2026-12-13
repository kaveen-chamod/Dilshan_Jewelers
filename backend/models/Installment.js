const mongoose = require("mongoose");
const { isValidDateOnly } = require("../utils/dateOnly");

const installmentSchema = new mongoose.Schema(
  {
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
        message: "Due date must be a valid YYYY-MM-DD date.",
      },
      immutable: true,
    },
    scheduledAmountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    paidAmountCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      default: 0,
    },
    outstandingAmountCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    status: {
      type: String,
      enum: ["PENDING", "PARTIAL", "PAID", "OVERDUE"],
      default: "PENDING",
      required: true,
    },
  },
  { timestamps: true },
);

installmentSchema.index(
  { loan: 1, installmentNumber: 1 },
  { unique: true },
);
installmentSchema.index({ loan: 1, dueDate: 1 }, { unique: true });
installmentSchema.index({ dueDate: 1, status: 1 });
installmentSchema.index({ customer: 1, dueDate: 1 });

module.exports = mongoose.model("Installment", installmentSchema);
