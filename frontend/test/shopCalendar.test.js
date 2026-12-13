import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getHolidayGroups,
  hasDuplicateHolidayDate,
  isValidDateOnly,
  WEEKDAYS,
} from '../src/services/shopCalendar.js'

test('exposes all seven weekday values and validates strict calendar dates', () => {
  assert.equal(WEEKDAYS.length, 7)
  assert.equal(isValidDateOnly('2024-02-29'), true)
  assert.equal(isValidDateOnly('2025-02-29'), false)
  assert.equal(isValidDateOnly('2026-2-03'), false)
})

test('holiday date uniqueness supports excluding the edited record', () => {
  const holidays = [
    { id: 'one', date: '2026-12-25' },
    { id: 'two', date: '2027-01-01' },
  ]

  assert.equal(hasDuplicateHolidayDate(holidays, '2026-12-25'), true)
  assert.equal(hasDuplicateHolidayDate(holidays, '2026-12-25', 'one'), false)
  assert.equal(hasDuplicateHolidayDate(holidays, '2027-01-02'), false)
})

test('separates past and upcoming holidays in the shop timezone', () => {
  const holidays = [
    { id: 'upcoming', date: '2027-01-01' },
    { id: 'past', date: '2026-12-30' },
    { id: 'today', date: '2026-12-31' },
  ]
  const groups = getHolidayGroups(
    holidays,
    'Asia/Colombo',
    new Date('2026-12-30T20:00:00.000Z'),
  )

  assert.deepEqual(
    groups.upcoming.map(({ id }) => id),
    ['today', 'upcoming'],
  )
  assert.deepEqual(
    groups.previous.map(({ id }) => id),
    ['past'],
  )
})
