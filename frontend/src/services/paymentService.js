import { api } from './api.js'

export async function listPayments(params, { signal } = {}) {
  const { data } = await api.get('/payments', { params, signal })
  return data
}

export async function getPayment(id) {
  const { data } = await api.get(`/payments/${encodeURIComponent(id)}`)
  return data
}

export async function listLoanPayments(id, params) {
  const { data } = await api.get(
    `/payments/loan/${encodeURIComponent(id)}`,
    { params },
  )
  return data
}

export async function listCustomerPayments(id, params) {
  const { data } = await api.get(
    `/payments/customer/${encodeURIComponent(id)}`,
    { params },
  )
  return data
}

export async function recordPayment(payment) {
  const { data } = await api.post('/payments', payment)
  return data
}
