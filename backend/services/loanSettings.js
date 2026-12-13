const LoanSettings = require("../models/LoanSettings");
const { INITIAL_DEFAULT_INTEREST_RATE_BPS } = require("../config/loanRate");

const SETTINGS_ID = "loan";

const getOrCreateLoanSettings = async () => {
  try {
    return await LoanSettings.findOneAndUpdate(
      { _id: SETTINGS_ID },
      {
        $setOnInsert: {
          defaultInterestRateBps: INITIAL_DEFAULT_INTEREST_RATE_BPS,
        },
      },
      { returnDocument: "after", upsert: true, runValidators: true },
    );
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }

    const settings = await LoanSettings.findById(SETTINGS_ID);
    if (!settings) {
      throw error;
    }
    return settings;
  }
};

const updateDefaultInterestRate = async (defaultInterestRateBps) => {
  await getOrCreateLoanSettings();
  return LoanSettings.findOneAndUpdate(
    { _id: SETTINGS_ID },
    { $set: { defaultInterestRateBps } },
    { returnDocument: "after", runValidators: true },
  );
};

module.exports = { getOrCreateLoanSettings, updateDefaultInterestRate };
