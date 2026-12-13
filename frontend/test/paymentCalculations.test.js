import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildPaymentAllocationPreview,
  parsePaymentAmountCents,
} from '../src/services/paymentCalculations.js'

test('parses collector payment input into integer cents without floating point', () => {
  assert.equal(parsePaymentAmountCents('12'), 1200)
  assert.equal(parsePaymentAmountCents('12.3'), 1230)
  assert.equal(parsePaymentAmountCents('12.34'), 1234)
  for (const value of ['', '0', '-1', '1.001', '1e2', '90071992547409.92']) {
    assert.equal(parsePaymentAmountCents(value), null)
  }
})

const installments = [
  { installmentNumber: 2, dueDate: '2026-01-02', outstandingAmountCents: 500 },
  { installmentNumber: 1, dueDate: '2026-01-01', outstandingAmountCents: 200 },
  { installmentNumber: 3, dueDate: '2026-01-03', outstandingAmountCents: 0 },
]

test('previews oldest-first allocation across partial and completed installments', () => {
  const preview = buildPaymentAllocationPreview(400, installments)

  assert.deepEqual(preview, {
    allocations: [
      { installmentNumber: 1, dueDate: '2026-01-01', amountCents: 200 },
      { installmentNumber: 2, dueDate: '2026-01-02', amountCents: 200 },
    ],
    unallocatedCents: 0,
  })
})

test('reports an unallocated remainder instead of silently dropping payment cents', () => {
  assert.deepEqual(buildPaymentAllocationPreview(800, installments), {
    allocations: [
      { installmentNumber: 1, dueDate: '2026-01-01', amountCents: 200 },
      { installmentNumber: 2, dueDate: '2026-01-02', amountCents: 500 },
    ],
    unallocatedCents: 100,
  })
})

test('rejects invalid preview amounts without floating-point allocation', () => {
  for (const amount of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(buildPaymentAllocationPreview(amount, installments), {
      allocations: [],
      unallocatedCents: amount,
    })
  }
})
