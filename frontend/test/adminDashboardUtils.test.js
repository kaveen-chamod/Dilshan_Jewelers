import assert from 'node:assert/strict'
import test from 'node:test'
import { getWeeklyCollectionData } from '../src/pages/adminDashboardUtils.js'

test('builds a complete seven-day collection series across month boundaries', () => {
  const rows = getWeeklyCollectionData('2026-03-02', [
    { date: '2026-02-24', amountCents: 1200 },
    { date: '2026-03-02', amountCents: 8500 },
  ])

  assert.equal(rows.length, 7)
  assert.equal(rows[0].date, '2026-02-24')
  assert.equal(rows[0].amountCents, 1200)
  assert.equal(rows[1].amountCents, 0)
  assert.equal(rows[6].date, '2026-03-02')
  assert.equal(rows[6].amountCents, 8500)
})

test('rejects invalid dashboard date values instead of rendering a false chart', () => {
  assert.throws(
    () => getWeeklyCollectionData('not-a-date'),
    /valid date-only value/,
  )
})
