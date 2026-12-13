const assert = require("node:assert/strict");
const test = require("node:test");
const {
  calculateLoanAmounts,
  parsePrincipalCents,
} = require("../services/loanCalculations");

test("calculates exact interest for the configured rate across supported durations", () => {
  for (const [durationMonths, expectedInterest] of [
    [3, 2100],
    [6, 4200],
    [12, 8400],
  ]) {
    assert.deepEqual(calculateLoanAmounts(10000, durationMonths, 700), {
      interestRateBps: 700,
      interestCents: expectedInterest,
      totalRepaymentCents: 10000 + expectedInterest,
    });
  }
});

test("rounds half-cent interest amounts half-up", () => {
  assert.equal(calculateLoanAmounts(1, 1, 5000).interestCents, 1);
  assert.equal(calculateLoanAmounts(1, 1, 4999).interestCents, 0);
  assert.equal(calculateLoanAmounts(1, 2, 2500).interestCents, 1);
});

test("supports both allowed rate boundaries and rejects unsafe repayments", () => {
  assert.equal(calculateLoanAmounts(10000, 3, 1).interestCents, 3);
  assert.equal(calculateLoanAmounts(10000, 12, 25000).interestCents, 300000);
  assert.throws(() => calculateLoanAmounts(Number.MAX_SAFE_INTEGER, 12, 25000));
  for (const rate of [0, 25001, 1.5, "700"]) {
    assert.throws(() => calculateLoanAmounts(10000, 3, rate));
  }
});

test("parses principal amounts into exact cents", () => {
  assert.equal(parsePrincipalCents("12.3"), 1230);
  assert.equal(parsePrincipalCents("0.01"), 1);
  assert.throws(() => parsePrincipalCents("90071992547409.92"));
});
