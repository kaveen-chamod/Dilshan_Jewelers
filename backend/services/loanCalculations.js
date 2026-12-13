const {
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
} = require("../config/loanRate");

const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

const parsePrincipalCents = (amount) => {
  if (typeof amount !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    throw new Error("Principal must be a positive amount with up to two decimal places.");
  }

  const [whole, fraction = ""] = amount.split(".");
  const cents = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (cents <= 0n || cents > MAX_SAFE_CENTS) {
    throw new Error("Principal amount is outside the supported range.");
  }

  return Number(cents);
};

const calculateLoanAmounts = (principalCents, durationMonths, interestRateBps) => {
  if (
    !Number.isSafeInteger(principalCents) ||
    principalCents <= 0 ||
    !Number.isSafeInteger(durationMonths) ||
    durationMonths <= 0 ||
    !Number.isSafeInteger(interestRateBps) ||
    interestRateBps < MIN_INTEREST_RATE_BPS ||
    interestRateBps > MAX_INTEREST_RATE_BPS
  ) {
    throw new Error("Loan terms are outside the supported range.");
  }

  const principal = BigInt(principalCents);
  const interest =
    (principal * BigInt(interestRateBps) * BigInt(durationMonths) + 5000n) /
    10000n;
  const total = principal + interest;

  if (total > MAX_SAFE_CENTS) {
    throw new Error("Loan amount is outside the supported range.");
  }

  return {
    interestRateBps,
    interestCents: Number(interest),
    totalRepaymentCents: Number(total),
  };
};

module.exports = { calculateLoanAmounts, parsePrincipalCents };
