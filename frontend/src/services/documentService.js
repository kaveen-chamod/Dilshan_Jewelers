import { api } from './api.js'

async function downloadPdf(path, filename) {
  const { data } = await api.get(path, { responseType: 'blob' })
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export async function downloadLoanAgreement(loanId) {
  return downloadPdf(
    `/loans/${encodeURIComponent(loanId)}/agreement.pdf`,
    `loan-agreement-${loanId}.pdf`,
  )
}

export async function downloadPaymentReceipt(paymentId, reference) {
  return downloadPdf(
    `/payments/${encodeURIComponent(paymentId)}/receipt.pdf`,
    `payment-receipt-${reference || paymentId}.pdf`,
  )
}
