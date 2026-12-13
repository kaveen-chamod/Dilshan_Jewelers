import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getSessionState,
  SESSION_UNAVAILABLE_MESSAGE,
} from '../src/auth/sessionState.js'
import { api } from '../src/services/api.js'

test('treats an unauthenticated startup as logged out without a session error', async () => {
  const state = await getSessionState(async () => {
    const error = new Error('Unauthenticated')
    error.response = { status: 401 }
    throw error
  })

  assert.deepEqual(state, { user: null, authError: '' })
})

test('shows session unavailable for network and server errors', async () => {
  const networkFailure = await getSessionState(async () => {
    throw new Error('Network Error')
  })
  const serverFailure = await getSessionState(async () => {
    const error = new Error('Service unavailable')
    error.response = { status: 503 }
    throw error
  })

  assert.deepEqual(networkFailure, {
    user: null,
    authError: SESSION_UNAVAILABLE_MESSAGE,
  })
  assert.deepEqual(serverFailure, {
    user: null,
    authError: SESSION_UNAVAILABLE_MESSAGE,
  })
})

test('does not show session unavailable for client responses', async () => {
  const state = await getSessionState(async () => {
    const error = new Error('Forbidden')
    error.response = { status: 403 }
    throw error
  })

  assert.deepEqual(state, { user: null, authError: '' })
})

test('restores a valid session when the current-user request succeeds', async () => {
  const user = {
    id: 'user-id',
    email: 'collector@example.invalid',
    role: 'collector',
  }
  const state = await getSessionState(async () => user)

  assert.deepEqual(state, { user, authError: '' })
})

test('sends session requests through Axios with credentials enabled', async () => {
  const originalAdapter = api.defaults.adapter
  let requestConfig
  api.defaults.adapter = async (config) => {
    requestConfig = config
    return {
      data: { status: 'ok' },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }

  try {
    await api.get('/auth/me')
    assert.equal(requestConfig.url, '/auth/me')
    assert.equal(requestConfig.withCredentials, true)
  } finally {
    api.defaults.adapter = originalAdapter
  }
})
