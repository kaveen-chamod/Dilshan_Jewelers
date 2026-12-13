import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from '../src/services/api.js'
import {
  downloadReport,
  getReport,
  listNotifications,
  retryNotification,
} from '../src/services/reportService.js'

const originalGet = api.get
const originalPost = api.post

test.afterEach(() => {
  api.get = originalGet
  api.post = originalPost
})

test('requests a filtered report and returns the report payload', async () => {
  let request
  const controller = new AbortController()
  api.get = async (path, options) => {
    request = { path, options }
    return { data: { report: { reportType: 'daily', amountCents: 500 } } }
  }

  const report = await getReport(
    'daily',
    { date: '2026-03-10' },
    { signal: controller.signal },
  )

  assert.deepEqual(report, { reportType: 'daily', amountCents: 500 })
  assert.equal(request.path, '/reports/daily')
  assert.deepEqual(request.options.params, { date: '2026-03-10' })
  assert.equal(request.options.signal, controller.signal)
})

test('requests PDF downloads as blobs with report filters', async () => {
  const pdf = new Blob(['%PDF'])
  let request
  api.get = async (path, options) => {
    request = { path, options }
    return { data: pdf }
  }

  const result = await downloadReport('overdue', { collectorId: 'collector-1' })

  assert.equal(result, pdf)
  assert.equal(request.path, '/reports/overdue.pdf')
  assert.deepEqual(request.options.params, { collectorId: 'collector-1' })
  assert.equal(request.options.responseType, 'blob')
})

test('lists and retries notification outbox records through Admin endpoints', async () => {
  const calls = []
  api.get = async (path, options) => {
    calls.push({ method: 'GET', path, options })
    return { data: { notifications: [] } }
  }
  api.post = async (path) => {
    calls.push({ method: 'POST', path })
    return { data: { notification: { deliveryStatus: 'SENT' } } }
  }

  await listNotifications({ limit: 20 })
  const result = await retryNotification('outbox/id')

  assert.equal(calls[0].path, '/notifications')
  assert.deepEqual(calls[0].options.params, { limit: 20 })
  assert.equal(calls[1].path, '/notifications/outbox%2Fid/retry')
  assert.equal(result.notification.deliveryStatus, 'SENT')
})
