import { ArrowLeft, Banknote, LoaderCircle, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../services/apiErrors.js'
import {
  getAssignedCustomer,
} from '../services/collectorService.js'
import {
  listCustomerPayments,
  recordPayment,
} from '../services/paymentService.js'
import { downloadPaymentReceipt } from '../services/documentService.js'
import {
  buildPaymentAllocationPreview,
  parsePaymentAmountCents,
} from '../services/paymentCalculations.js'
import './CollectorPages.css'

const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD', 'OTHER']
const money = (cents) => new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
  minimumFractionDigits: 2,
}).format((cents || 0) / 100)

function CollectorCustomerPage() {
  const { customerId } = useParams()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState(null)
  const [payments, setPayments] = useState([])
  const [paymentsPage, setPaymentsPage] = useState(1)
  const [paymentsPagination, setPaymentsPagination] = useState({
    totalCount: 0,
    totalPages: 0,
  })
  const [paymentsLoading, setPaymentsLoading] = useState(true)
  const [paymentsError, setPaymentsError] = useState('')
  const [paymentsRefresh, setPaymentsRefresh] = useState(0)
  const [documentError, setDocumentError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await getAssignedCustomer(customerId)
      setData(result)
      setPaymentDate((current) => current || result.date)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to load customer details.'))
    } finally {
      setLoading(false)
    }
  }, [customerId])

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0)
    return () => window.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    let active = true
    const loadPayments = async () => {
      setPaymentsLoading(true)
      setPaymentsError('')
      try {
        const result = await listCustomerPayments(customerId, {
          page: paymentsPage,
          limit: 10,
        })
        if (active) {
          setPayments(result.payments)
          setPaymentsPagination(result.pagination)
        }
      } catch (requestError) {
        if (active) {
          setPaymentsError(
            getApiErrorMessage(
              requestError,
              'Unable to load payment history.',
            ),
          )
        }
      } finally {
        if (active) setPaymentsLoading(false)
      }
    }
    loadPayments()
    return () => {
      active = false
    }
  }, [customerId, paymentsPage, paymentsRefresh])

  const amountCents = parsePaymentAmountCents(amount)

  const submitPayment = async (event, selectedLoan, preview) => {
    event.preventDefault()
    setFormError('')
    setSuccess(null)
    if (!selectedLoan || !amountCents) {
      setFormError('Enter a payment amount greater than zero with up to two decimals.')
      return
    }
    if (amountCents > selectedLoan.remainingBalanceCents || preview.unallocatedCents > 0) {
      setFormError(`Payment cannot exceed the remaining balance of ${money(selectedLoan.remainingBalanceCents)}.`)
      return
    }

    setSaving(true)
    try {
      const result = await recordPayment({
        loanId: selectedLoan.id,
        amountCents,
        paymentDate,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey: globalThis.crypto.randomUUID(),
      })
      setSuccess({
        ...result.payment,
        notification: result.notification,
        loanId: selectedLoan.id,
      })
      setAmount('')
      setReferenceNumber('')
      setNotes('')
      await load()
      setPaymentsPage(1)
      setPaymentsRefresh((value) => value + 1)
      window.dispatchEvent(new Event('collector-data-updated'))
    } catch (requestError) {
      setFormError(getApiErrorMessage(requestError, 'Unable to record payment.'))
    } finally {
      setSaving(false)
    }
  }

  const downloadReceipt = async (payment) => {
    setDocumentError('')
    try {
      await downloadPaymentReceipt(payment.id, payment.paymentReference)
    } catch (requestError) {
      setDocumentError(
        getApiErrorMessage(requestError, 'Unable to download the payment receipt.'),
      )
    }
  }

  if (loading && !data) {
    return <div className="collector-page-state" role="status"><LoaderCircle className="icon-spin" size={22} /> Loading customer…</div>
  }
  if (error && !data) {
    return <div className="collector-workspace"><p className="collector-dashboard-error" role="alert">{error}</p><Link className="collector-back-link" to="/collector/customers"><ArrowLeft size={15} /> Assigned customers</Link></div>
  }

  return (
    <div className="collector-workspace">
      <header className="collector-workspace__heading">
        <div>
          <p className="eyebrow">CUSTOMER COLLECTION PROFILE</p>
          <h1>{data.customer.fullName}</h1>
          <p>{data.customer.phone}</p>
        </div>
        <div className="collector-workspace__heading-actions">
          <Link className="collector-back-link" to="/collector/customers"><ArrowLeft size={15} /> Customers</Link>
          <button className="collector-refresh" type="button" onClick={load} disabled={loading} aria-label="Refresh customer details"><RefreshCw size={16} /></button>
        </div>
      </header>

      {error && <p className="collector-dashboard-error" role="alert">{error}</p>}
      {data.loans.length === 0 ? (
        <section className="collector-section"><div className="collector-page-state collector-page-state--empty">No approved loan schedules are available for this customer.</div></section>
      ) : data.loans.map((loan) => {
        const preview = amountCents
          ? buildPaymentAllocationPreview(amountCents, loan.installments)
          : { allocations: [], unallocatedCents: amountCents || 0 }
        return (
        <section className="collector-section collector-loan-section" key={loan.id}>
          <header className="collector-section__heading collector-loan-heading">
            <div><p className="eyebrow">APPROVED LOAN · {loan.id.slice(-8).toUpperCase()}</p><h2>Repayment overview</h2></div>
            <span className="collector-status">Approved</span>
          </header>
          <div className="collector-loan-summary">
            <div><span>Total repayment</span><strong>{money(loan.totalRepaymentCents)}</strong></div>
            <div><span>Total paid</span><strong>{money(loan.totalPaidCents)}</strong></div>
            <div><span>Remaining balance</span><strong>{money(loan.remainingBalanceCents)}</strong></div>
            <div><span>Outstanding installments</span><strong>{loan.installments.filter((item) => item.outstandingAmountCents > 0).length}</strong></div>
          </div>
          <h3 className="collector-subheading">Installment schedule</h3>
          <div className="collector-table-scroll">
            <table className="collector-data-table">
              <thead><tr><th>#</th><th>Due date</th><th>Scheduled</th><th>Paid</th><th>Outstanding</th><th>Status</th></tr></thead>
              <tbody>
                {loan.installments.map((item) => (
                  <tr key={item.id}>
                    <td>{item.installmentNumber}</td><td>{item.dueDate}</td>
                    <td>{money(item.scheduledAmountCents)}</td><td>{money(item.paidAmountCents)}</td>
                    <td>{money(item.outstandingAmountCents)}</td><td><span className={`collector-status${item.status === 'OVERDUE' ? ' is-overdue' : ''}`}>{item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {loan.remainingBalanceCents > 0 && (
            <form className="collector-payment-form" onSubmit={(event) => submitPayment(event, loan, preview)}>
              <div className="collector-subheading-row"><div><p className="eyebrow">SECURE TRANSACTION</p><h3>Record payment</h3></div><Banknote size={18} /></div>
              {formError && <p className="collector-dashboard-error" role="alert">{formError}</p>}
              {success?.loanId === loan.id && (
                <div className="collector-payment-success" role="status">
                  <strong>Payment recorded · {success.paymentReference}</strong>
                  <span>{money(success.amountCents)} received. Remaining balance: {money(success.remainingLoanBalanceCents)}.</span>
                  <span>{success.allocations.map((item) => `Installment ${item.installmentNumber}: ${money(item.amountCents)}`).join(' · ')}</span>
                  {success.notification?.deliveryStatus === 'FAILED' && <span>Email failed: {success.notification.lastFailureReason || 'retry it from Admin Reports.'}</span>}
                  <button className="button button--secondary" type="button" onClick={() => downloadReceipt(success)}>Download receipt PDF</button>
                </div>
              )}
              <div className="collector-payment-fields">
                <label>Amount (LKR)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required /></label>
                <label>Payment date<input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
                <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>{PAYMENT_METHODS.map((method) => <option value={method} key={method}>{method.replace('_', ' ')}</option>)}</select></label>
                <label>Reference number (optional)<input maxLength={120} value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} /></label>
                <label className="collector-payment-fields__wide">Notes (optional)<textarea maxLength={500} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              </div>
              {amountCents && preview.allocations.length > 0 && (
                <div className="collector-allocation-preview">
                  <strong>Expected oldest-first allocation</strong>
                  {preview.allocations.map((item) => <span key={item.installmentNumber}>Installment {item.installmentNumber} · {item.dueDate}: {money(item.amountCents)}</span>)}
                </div>
              )}
              {amountCents && preview.unallocatedCents > 0 && (
                <p className="collector-dashboard-error" role="alert">
                  The entered amount is greater than the outstanding installment total.
                </p>
              )}
              <button className="button button--primary" type="submit" disabled={saving || !amountCents || amountCents > loan.remainingBalanceCents || preview.unallocatedCents > 0}>
                {saving ? 'Recording…' : 'Record payment'}
              </button>
            </form>
          )}
        </section>
      )})}

      <section className="collector-section">
        <header className="collector-section__heading"><div><p className="eyebrow">PAYMENT HISTORY</p><h2>Payments recorded by you</h2></div><span>{paymentsPagination.totalCount} payments</span></header>
        {paymentsError && <p className="collector-dashboard-error" role="alert">{paymentsError}</p>}
        {documentError && <p className="collector-dashboard-error" role="alert">{documentError}</p>}
        {paymentsLoading ? (
          <div className="collector-page-state" role="status"><LoaderCircle className="icon-spin" size={20} /> Loading payment history…</div>
        ) : payments.length === 0 ? (
          <div className="collector-page-state collector-page-state--empty">No payment history recorded by this collector for this customer.</div>
        ) : (
          <div className="collector-table-scroll">
            <table className="collector-data-table">
              <thead><tr><th>Reference</th><th>Date</th><th>Amount</th><th>Method</th><th>Allocation</th><th>Receipt</th></tr></thead>
              <tbody>{payments.map((payment) => (
                <tr key={payment.id}><td>{payment.paymentReference}</td><td>{payment.paymentDate}</td><td>{money(payment.amountCents)}</td><td>{payment.paymentMethod.replace('_', ' ')}</td><td>{payment.allocations.map((item) => `#${item.installmentNumber}: ${money(item.amountCents)}`).join(', ')}</td><td><button className="button button--secondary" type="button" onClick={() => downloadReceipt(payment)}>PDF</button></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {paymentsPagination.totalPages > 1 && (
          <div className="collector-customer-pagination">
            <span>Page {paymentsPage} of {paymentsPagination.totalPages}</span>
            <div>
              <button type="button" disabled={paymentsPage <= 1 || paymentsLoading} onClick={() => setPaymentsPage((page) => page - 1)}>Previous</button>
              <button type="button" disabled={paymentsPage >= paymentsPagination.totalPages || paymentsLoading} onClick={() => setPaymentsPage((page) => page + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

export default CollectorCustomerPage
