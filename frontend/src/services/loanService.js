import { api } from './api.js'

export async function listLoans(params) {
  const { data } = await api.get('/loans', { params })
  return data
}

export async function getLoan(id) {
  const { data } = await api.get(`/loans/${encodeURIComponent(id)}`)
  return data
}

export async function getLoanInstallments(id) {
  const { data } = await api.get(
    `/loans/${encodeURIComponent(id)}/installments`,
  )
  return data
}

export async function getTodayInstallments() {
  const { data } = await api.get('/installments/today')
  return data
}

export async function getOverdueInstallments() {
  const { data } = await api.get('/installments/overdue')
  return data
}

export async function createLoan(loan) {
  const { data } = await api.post('/loans', loan)
  return data
}

export async function approveLoan(id) {
  const { data } = await api.post(
    `/loans/${encodeURIComponent(id)}/approve`,
  )
  return data
}

export async function rejectLoan(id) {
  const { data } = await api.post(
    `/loans/${encodeURIComponent(id)}/reject`,
  )
  return data
}
