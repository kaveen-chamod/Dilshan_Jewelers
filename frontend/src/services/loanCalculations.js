export const LOAN_DURATIONS = [3, 6, 12]
export const MIN_INTEREST_RATE_BPS = 1
export const MAX_INTEREST_RATE_BPS = 25000

const MAX_PRINCIPAL_CENTS = BigInt(Number.MAX_SAFE_INTEGER)

export function parseInterestRateBps(value) {
  if (typeof value !== 'string' || !/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) {
    return null
  }

  const [whole, fraction = ''] = value.split('.')
  const rateBps = Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0'))

  if (
    rateBps < MIN_INTEREST_RATE_BPS ||
    rateBps > MAX_INTEREST_RATE_BPS
  ) {
    return null
  }

  return rateBps
}

export function formatRateBps(rateBps) {
  if (
    !Number.isSafeInteger(rateBps) ||
    rateBps < MIN_INTEREST_RATE_BPS ||
    rateBps > MAX_INTEREST_RATE_BPS
  ) {
    return '—'
  }

  return `${Math.floor(rateBps / 100)}.${String(rateBps % 100).padStart(2, '0')}`
}

export function parsePrincipalCents(value) {
  if (typeof value !== 'string' || !/^\d{1,13}(?:\.\d{1,2})?$/.test(value)) {
    return null
  }

  const [whole, fraction = ''] = value.split('.')
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0')

  if (cents <= 0n || cents > MAX_PRINCIPAL_CENTS) {
    return null
  }

  return Number(cents)
}

export function calculateLoanTerms(
  principalCents,
  durationMonths,
  interestRateBps,
) {
  if (
    !Number.isSafeInteger(principalCents) ||
    principalCents <= 0 ||
    !LOAN_DURATIONS.includes(Number(durationMonths)) ||
    !Number.isSafeInteger(interestRateBps) ||
    interestRateBps < MIN_INTEREST_RATE_BPS ||
    interestRateBps > MAX_INTEREST_RATE_BPS
  ) {
    return null
  }

  const principal = BigInt(principalCents)
  const interest =
    (principal * BigInt(interestRateBps) * BigInt(durationMonths) + 5000n) /
    10000n
  const total = principal + interest

  if (interest > MAX_PRINCIPAL_CENTS || total > MAX_PRINCIPAL_CENTS) {
    return null
  }

  return {
    principalCents,
    interestCents: Number(interest),
    totalRepaymentCents: Number(total),
  }
}

export function formatLkrCents(cents) {
  if (!Number.isSafeInteger(cents)) {
    return '—'
  }

  const value = BigInt(cents)
  const whole = value / 100n
  const fraction = String(value % 100n).padStart(2, '0')
  return `LKR ${whole.toLocaleString('en-LK')}.${fraction}`
}
