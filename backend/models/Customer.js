const mongoose = require("mongoose");
const { normalizeNic, normalizePhone } = require("../services/customerNormalization");

const customerSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    nic: {
      type: String,
      required: true,
      set: normalizeNic,
      minlength: 10,
      maxlength: 12,
      validate: {
        validator: (value) => /^(?:\d{9}[VX]|\d{12})$/.test(value),
        message: "NIC is invalid.",
      },
    },
    phone: {
      type: String,
      required: true,
      set: normalizePhone,
      maxlength: 16,
      validate: {
        validator: (value) => /^\+?[0-9]{7,15}$/.test(value),
        message: "Phone number is invalid.",
      },
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    address: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    dateOfBirth: {
      type: Date,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    assignedCollector: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignmentVersion: {
      type: Number,
      min: 0,
      validate: Number.isSafeInteger,
      default: 0,
      select: false,
    },
  },
  { timestamps: true },
);

customerSchema.index({ nic: 1 }, { unique: true });
customerSchema.index({ isActive: 1, createdAt: -1 });
customerSchema.index({ fullName: 1 });
customerSchema.index({ phone: 1 });
customerSchema.index({ assignedCollector: 1, isActive: 1, fullName: 1 });

module.exports = mongoose.model("Customer", customerSchema);
