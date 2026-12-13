export function parsePaymentAmountCents(input) {
  if (typeof input !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(input)) {
    return null
  }
  const [whole, fraction = ''] = input.split('.')
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return cents > 0n && cents <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(cents)
    : null
}

export function buildPaymentAllocationPreview(amountCents, installments) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return { allocations: [], unallocatedCents: amountCents }
  }

  let remaining = BigInt(amountCents)
  const allocations = []
  const oldestFirst = [...installments]
    .filter((installment) => installment.outstandingAmountCents > 0)
    .sort((left, right) =>
      left.dueDate.localeCompare(right.dueDate)
      || left.installmentNumber - right.installmentNumber,
    )

  for (const installment of oldestFirst) {
    if (remaining === 0n) break
    const outstanding = BigInt(installment.outstandingAmountCents)
    const amount = remaining < outstanding ? remaining : outstanding
    allocations.push({
      installmentNumber: installment.installmentNumber,
      dueDate: installment.dueDate,
      amountCents: Number(amount),
    })
    remaining -= amount
  }
  return { allocations, unallocatedCents: Number(remaining) }
}
