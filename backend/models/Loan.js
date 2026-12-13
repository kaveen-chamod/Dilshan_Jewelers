const mongoose = require("mongoose");
const {
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
} = require("../config/loanRate");

const loanSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      immutable: true,
    },
    principalCents: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    interestRateBps: {
      type: Number,
      required: true,
      min: MIN_INTEREST_RATE_BPS,
      max: MAX_INTEREST_RATE_BPS,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    interestCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    totalRepaymentCents: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    durationMonths: {
      type: Number,
      required: true,
      enum: [3, 6, 12],
      immutable: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED"],
      default: "PENDING",
      required: true,
    },
    appliedAt: {
      type: Date,
      default: Date.now,
      required: true,
      immutable: true,
    },
    decidedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

loanSchema.index({ customer: 1, createdAt: -1 });
loanSchema.index({ status: 1, createdAt: -1 });
loanSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model("Loan", loanSchema);
