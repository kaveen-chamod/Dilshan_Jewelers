import assert from 'node:assert/strict'
import test from 'node:test'
import { getCustomerListStateAfterCreate } from '../src/pages/customerListState.js'

test('creation resets list filters and schedules a fresh first-page request', () => {
  const previousState = {
    page: 4,
    status: 'inactive',
    searchInput: 'older record',
    search: 'older record',
    refreshKey: 2,
  }

  assert.deepEqual(getCustomerListStateAfterCreate(previousState), {
    page: 1,
    status: 'all',
    searchInput: '',
    search: '',
    refreshKey: 3,
  })
})
