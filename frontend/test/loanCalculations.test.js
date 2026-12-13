import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateLoanTerms,
  formatRateBps,
  formatLkrCents,
  parseInterestRateBps,
  parsePrincipalCents,
} from '../src/services/loanCalculations.js'

test('parses monetary input into integer cents without floating point', () => {
  assert.equal(parsePrincipalCents('1250'), 125000)
  assert.equal(parsePrincipalCents('1250.4'), 125040)
  assert.equal(parsePrincipalCents('1250.45'), 125045)
  assert.equal(parsePrincipalCents('0'), null)
  assert.equal(parsePrincipalCents('1.001'), null)
})

test('calculates the 7% flat interest snapshot for each allowed term', () => {
  assert.deepEqual(calculateLoanTerms(10000, 3, 700), {
    principalCents: 10000,
    interestCents: 2100,
    totalRepaymentCents: 12100,
  })
  assert.deepEqual(calculateLoanTerms(10000, 6, 700), {
    principalCents: 10000,
    interestCents: 4200,
    totalRepaymentCents: 14200,
  })
  assert.deepEqual(calculateLoanTerms(10000, 12, 700), {
    principalCents: 10000,
    interestCents: 8400,
    totalRepaymentCents: 18400,
  })
})

test('parses and formats basis-point rates within the accepted range', () => {
  assert.equal(parseInterestRateBps('0.01'), 1)
  assert.equal(parseInterestRateBps('7'), 700)
  assert.equal(parseInterestRateBps('7.25'), 725)
  assert.equal(parseInterestRateBps('250'), 25000)
  assert.equal(parseInterestRateBps('0'), null)
  assert.equal(parseInterestRateBps('250.01'), null)
  assert.equal(parseInterestRateBps('1.001'), null)
  assert.equal(formatRateBps(725), '7.25')
})

test('applies individual rates and rounds half-cents half up', () => {
  assert.deepEqual(calculateLoanTerms(10000, 3, 250), {
    principalCents: 10000,
    interestCents: 750,
    totalRepaymentCents: 10750,
  })
  assert.equal(calculateLoanTerms(1666, 3, 1).interestCents, 0)
  assert.equal(calculateLoanTerms(1667, 3, 1).interestCents, 1)
})

test('rejects invalid terms and formats amounts from integer cents', () => {
  assert.equal(calculateLoanTerms(10000, 9, 700), null)
  assert.equal(calculateLoanTerms(10000, 3, 0), null)
  assert.equal(calculateLoanTerms(10000, 3, 25001), null)
  assert.equal(calculateLoanTerms(1.5, 3, 700), null)
  assert.equal(formatLkrCents(123456), 'LKR 1,234.56')
})
