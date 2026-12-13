const mongoose = require("mongoose");

const notificationOutboxSchema = new mongoose.Schema(
  {
    dedupeKey: { type: String, required: true, unique: true, immutable: true },
    type: {
      type: String,
      enum: ["LOAN_APPROVED", "PAYMENT_RECORDED"],
      required: true,
      immutable: true,
    },
    loan: { type: mongoose.Schema.Types.ObjectId, ref: "Loan", default: null },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "SENT", "FAILED"],
      default: "PENDING",
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    lastFailureReason: { type: String, default: null, maxlength: 200 },
    recipientEmail: { type: String, default: null, maxlength: 254 },
    leaseExpiresAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true },
);

notificationOutboxSchema.index({ status: 1, createdAt: -1 });
notificationOutboxSchema.index({ customer: 1, createdAt: -1 });

module.exports = mongoose.model("NotificationOutbox", notificationOutboxSchema);
