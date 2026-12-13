const mongoose = require("mongoose");
const {
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
} = require("../config/loanRate");

const loanSettingsSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      default: "loan",
    },
    defaultInterestRateBps: {
      type: Number,
      required: true,
      min: MIN_INTEREST_RATE_BPS,
      max: MAX_INTEREST_RATE_BPS,
      validate: Number.isSafeInteger,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("LoanSettings", loanSettingsSchema);
