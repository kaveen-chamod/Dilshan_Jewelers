import { api } from './api.js'

export async function listCustomers(params, { signal } = {}) {
  const { data } = await api.get('/customers', { params, signal })
  return data
}

export async function getCustomer(id) {
  const { data } = await api.get(`/customers/${encodeURIComponent(id)}`)
  return data
}

export async function createCustomer(customer) {
  const { data } = await api.post('/customers', customer)
  return data
}

export async function updateCustomer(id, customer) {
  const { data } = await api.put(
    `/customers/${encodeURIComponent(id)}`,
    customer,
  )
  return data
}
