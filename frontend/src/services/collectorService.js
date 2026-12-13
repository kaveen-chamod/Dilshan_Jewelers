import { api } from './api.js'

export async function listCollectors(params) {
  const { data } = await api.get('/collectors', { params })
  return data
}

export async function getCollector(id, params) {
  const { data } = await api.get(`/collectors/${encodeURIComponent(id)}`, {
    params,
  })
  return data
}

export async function createCollector(collector) {
  const { data } = await api.post('/collectors', collector)
  return data
}

export async function updateCollector(id, collector) {
  const { data } = await api.put(
    `/collectors/${encodeURIComponent(id)}`,
    collector,
  )
  return data
}

export async function updateCollectorStatus(id, isActive) {
  const { data } = await api.patch(
    `/collectors/${encodeURIComponent(id)}/status`,
    { isActive },
  )
  return data
}

export async function updateCollectorCustomers(
  id,
  { customerIds, removeCustomerIds = [] },
) {
  const { data } = await api.put(
    `/collectors/${encodeURIComponent(id)}/customers`,
    { customerIds, removeCustomerIds },
  )
  return data
}

export async function getCollectorDashboard() {
  const { data } = await api.get('/collector/dashboard')
  return data
}

export async function listAssignedCustomers(params) {
  const { data } = await api.get('/collector/customers', { params })
  return data
}

export async function getAssignedCustomer(id) {
  const { data } = await api.get(
    `/collector/customers/${encodeURIComponent(id)}`,
  )
  return data
}
