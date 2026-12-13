import { api } from './api.js'

export async function getReport(type, params = {}, { signal } = {}) {
  const { data } = await api.get(`/reports/${encodeURIComponent(type)}`, {
    params,
    signal,
  })
  return data.report
}

export async function downloadReport(type, params = {}) {
  const { data } = await api.get(
    `/reports/${encodeURIComponent(type)}.pdf`,
    { params, responseType: 'blob' },
  )
  return data
}

export async function listNotifications(params = {}) {
  const { data } = await api.get('/notifications', { params })
  return data
}

export async function retryNotification(id) {
  const { data } = await api.post(
    `/notifications/${encodeURIComponent(id)}/retry`,
  )
  return data
}
