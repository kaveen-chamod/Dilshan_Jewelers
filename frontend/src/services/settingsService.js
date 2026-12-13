import { api } from './api.js'

export async function getLoanSettings() {
  const { data } = await api.get('/settings/loan')
  return data
}

export async function updateLoanSettings(settings) {
  const { data } = await api.put('/settings/loan', settings)
  return data
}

export async function getShopSettings() {
  const { data } = await api.get('/settings/shop')
  return data
}

export async function updateShopWorkingDays(settings) {
  const { data } = await api.put('/settings/shop/working-days', settings)
  return data
}

export async function updateBusinessDetails(settings) {
  const { data } = await api.put('/settings/business', settings)
  return data
}

export async function addShopHoliday(holiday) {
  const { data } = await api.post('/settings/shop/holidays', holiday)
  return data
}

export async function updateShopHoliday(id, holiday) {
  const { data } = await api.put(
    `/settings/shop/holidays/${encodeURIComponent(id)}`,
    holiday,
  )
  return data
}

export async function deleteShopHoliday(id) {
  const { data } = await api.delete(
    `/settings/shop/holidays/${encodeURIComponent(id)}`,
  )
  return data
}
