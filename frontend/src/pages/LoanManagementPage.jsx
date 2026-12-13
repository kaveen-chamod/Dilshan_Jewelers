import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  CalendarDays,
  CircleAlert,
  Eye,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { getApiErrorMessage } from '../services/apiErrors.js'
import { listCustomers } from '../services/customerService.js'
import {
  approveLoan,
  createLoan,
  getLoan,
  getLoanInstallments,
  getOverdueInstallments,
  getTodayInstallments,
  listLoans,
  rejectLoan,
} from '../services/loanService.js'
import { listLoanPayments, recordPayment } from '../services/paymentService.js'
import {
  downloadLoanAgreement,
  downloadPaymentReceipt,
} from '../services/documentService.js'
import { buildPaymentAllocationPreview } from '../services/paymentCalculations.js'
import {
  calculateLoanTerms,
  formatRateBps,
  formatLkrCents,
  LOAN_DURATIONS,
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
  parseInterestRateBps,
  parsePrincipalCents,
} from '../services/loanCalculations.js'
import { getLoanSettings } from '../services/settingsService.js'
import './LoanManagementPage.css'

const PAGE_SIZE = 10
const PAYMENT_HISTORY_PAGE_SIZE = 10
const initialCreateForm = { customerId: '', principal: '', durationMonths: '3' }
const initialPaymentForm = {
  amount: '',
  paymentDate: '',
  paymentMethod: 'CASH',
  referenceNumber: '',
  notes: '',
}

const formatDate = (value) => {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-LK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

const formatDateOnly = (value) => {
  if (!value) return '—'
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-LK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

const getServerFieldErrors = (error) =>
  (error.response?.data?.errors || []).reduce((errors, item) => {
    errors[item.field] = item.message
    return errors
  }, {})

const getLocalDateOnly = () => {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function LoanManagementPage() {
  const [loans, setLoans] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    totalCount: 0,
    totalPages: 0,
  })
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [success, setSuccess] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(initialCreateForm)
  const [defaultInterestRateBps, setDefaultInterestRateBps] = useState(null)
  const [isLoadingDefaultRate, setIsLoadingDefaultRate] = useState(false)
  const [defaultRateError, setDefaultRateError] = useState('')
  const [rateRetryKey, setRateRetryKey] = useState(0)
  const [useGlobalRate, setUseGlobalRate] = useState(true)
  const [customRateInput, setCustomRateInput] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerResults, setCustomerResults] = useState([])
  const [customerLoading, setCustomerLoading] = useState(false)
  const [customerError, setCustomerError] = useState('')
  const [formErrors, setFormErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [decisionError, setDecisionError] = useState('')
  const [busyLoanId, setBusyLoanId] = useState('')
  const [detailLoan, setDetailLoan] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [loanInstallments, setLoanInstallments] = useState([])
  const [installmentSummary, setInstallmentSummary] = useState(null)
  const [installmentsLoading, setInstallmentsLoading] = useState(false)
  const [installmentsError, setInstallmentsError] = useState('')
  const [collectionPeriod, setCollectionPeriod] = useState('today')
  const [dailyInstallments, setDailyInstallments] = useState([])
  const [dailyDate, setDailyDate] = useState('')
  const [dailyLoading, setDailyLoading] = useState(true)
  const [dailyError, setDailyError] = useState('')
  const [dailyRefreshKey, setDailyRefreshKey] = useState(0)
  const [scheduleRefreshKey, setScheduleRefreshKey] = useState(0)
  const [paymentHistoryRefreshKey, setPaymentHistoryRefreshKey] = useState(0)
  const [paymentHistory, setPaymentHistory] = useState([])
  const [paymentHistoryPagination, setPaymentHistoryPagination] = useState({
    page: 1,
    limit: PAYMENT_HISTORY_PAGE_SIZE,
    totalCount: 0,
    totalPages: 0,
  })
  const [paymentHistoryPage, setPaymentHistoryPage] = useState(1)
  const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(false)
  const [paymentHistoryError, setPaymentHistoryError] = useState('')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [paymentForm, setPaymentForm] = useState(initialPaymentForm)
  const [paymentFormError, setPaymentFormError] = useState('')
  const [paymentFieldError, setPaymentFieldError] = useState('')
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState('')
  const [isRecordingPayment, setIsRecordingPayment] = useState(false)
  const [paymentResult, setPaymentResult] = useState(null)
  const [paymentRefreshError, setPaymentRefreshError] = useState('')
  const [documentError, setDocumentError] = useState('')
  const [downloadingDocumentId, setDownloadingDocumentId] = useState('')

  useEffect(() => {
    let active = true

    const load = async () => {
      setIsLoading(true)
      setLoadError('')

      try {
        const result = await listLoans({
          page,
          limit: PAGE_SIZE,
          status,
          search,
        })

        if (active) {
          setLoans(result.loans)
          setPagination(result.pagination)
        }
      } catch (error) {
        if (active) {
          setLoadError(getApiErrorMessage(error, 'Unable to load loans. Try again.'))
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    load()

    return () => {
      active = false
    }
  }, [page, refreshKey, search, status])

  useEffect(() => {
    let active = true
    const load = async () => {
      setDailyLoading(true)
      setDailyError('')
      try {
        const result =
          collectionPeriod === 'today'
            ? await getTodayInstallments()
            : await getOverdueInstallments()
        if (active) {
          setDailyInstallments(result.installments)
          setDailyDate(result.date)
        }
      } catch (error) {
        if (active) {
          setDailyError(
            getApiErrorMessage(error, 'Unable to load installments. Try again.'),
          )
        }
      } finally {
        if (active) setDailyLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [collectionPeriod, dailyRefreshKey])

  const detailLoanId = detailLoan?.id
  const detailLoanStatus = detailLoan?.status

  useEffect(() => {
    if (!detailLoanId || detailLoanStatus !== 'APPROVED') return undefined

    let active = true
    const load = async () => {
      setInstallmentsLoading(true)
      setInstallmentsError('')
      try {
        const result = await getLoanInstallments(detailLoanId)
        if (active) {
          setLoanInstallments(result.installments)
          setInstallmentSummary(result.summary)
        }
      } catch (error) {
        if (active) {
          setInstallmentsError(
            getApiErrorMessage(error, 'Unable to load the installment schedule.'),
          )
        }
      } finally {
        if (active) setInstallmentsLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [detailLoanId, detailLoanStatus, scheduleRefreshKey])

  useEffect(() => {
    if (!detailLoanId || detailLoanStatus !== 'APPROVED') return undefined

    let active = true
    const load = async () => {
      setPaymentHistoryLoading(true)
      setPaymentHistoryError('')
      try {
        const result = await listLoanPayments(detailLoanId, {
          page: paymentHistoryPage,
          limit: PAYMENT_HISTORY_PAGE_SIZE,
        })
        if (active) {
          setPaymentHistory(result.payments)
          setPaymentHistoryPagination(result.pagination)
        }
      } catch (error) {
        if (active) {
          setPaymentHistoryError(
            getApiErrorMessage(error, 'Unable to load payment history.'),
          )
        }
      } finally {
        if (active) setPaymentHistoryLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [
    detailLoanId,
    detailLoanStatus,
    paymentHistoryPage,
    paymentHistoryRefreshKey,
  ])

  useEffect(() => {
    if (!createOpen) return undefined

    let active = true
    const loadRate = async () => {
      try {
        const { settings } = await getLoanSettings()
        if (active) setDefaultInterestRateBps(settings.defaultInterestRateBps)
      } catch (error) {
        if (active) {
          setDefaultRateError(
            getApiErrorMessage(error, 'Unable to load the global interest rate.'),
          )
        }
      } finally {
        if (active) setIsLoadingDefaultRate(false)
      }
    }

    loadRate()

    return () => {
      active = false
    }
  }, [createOpen, rateRetryKey])

  useEffect(() => {
    if (!createOpen) return undefined

    let active = true
    const timer = setTimeout(async () => {
      setCustomerLoading(true)
      setCustomerError('')

      try {
        const result = await listCustomers({
          page: 1,
          limit: 100,
          status: 'active',
          search: customerSearch.trim(),
        })
        if (active) setCustomerResults(result.customers)
      } catch (error) {
        if (active) {
          setCustomerError(
            getApiErrorMessage(error, 'Unable to load active customers.'),
          )
        }
      } finally {
        if (active) setCustomerLoading(false)
      }
    }, 200)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [createOpen, customerSearch])

  const openCreateDialog = () => {
    setForm(initialCreateForm)
    setDefaultInterestRateBps(null)
    setIsLoadingDefaultRate(true)
    setDefaultRateError('')
    setUseGlobalRate(true)
    setCustomRateInput('')
    setSelectedCustomer(null)
    setCustomerSearch('')
    setCustomerResults([])
    setCustomerError('')
    setFormErrors({})
    setFormError('')
    setCreateOpen(true)
  }

  const closeCreateDialog = () => {
    if (isSaving) return
    setCreateOpen(false)
  }

  const handleSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const refreshLoans = () => setRefreshKey((current) => current + 1)

  const handleCreate = async (event) => {
    event.preventDefault()
    const errors = {}
    const principalCents = parsePrincipalCents(form.principal.trim())
    const interestRateBps = useGlobalRate
      ? defaultInterestRateBps
      : parseInterestRateBps(customRateInput.trim())
    const terms = calculateLoanTerms(
      principalCents,
      Number(form.durationMonths),
      interestRateBps,
    )
    if (!selectedCustomer) errors.customerId = 'Select an active customer.'
    if (!principalCents) errors.principal = 'Enter a positive amount with up to 2 decimal places.'
    else if (interestRateBps === null) {
      errors.interestRateBps = useGlobalRate
        ? 'The global interest rate is unavailable. Try loading it again.'
        : `Enter a rate from ${formatRateBps(MIN_INTEREST_RATE_BPS)}% to ${formatRateBps(MAX_INTEREST_RATE_BPS)}%, with up to 2 decimal places.`
    } else if (!terms) {
      errors.principal = 'This amount is too large to calculate safely.'
    }
    setFormErrors(errors)
    setFormError('')

    if (Object.keys(errors).length > 0) return

    setIsSaving(true)
    try {
      const loanInput = {
        customerId: selectedCustomer.id,
        principal: form.principal.trim(),
        durationMonths: Number(form.durationMonths),
      }
      if (!useGlobalRate) loanInput.interestRateBps = interestRateBps

      const { loan } = await createLoan(loanInput)
      setCreateOpen(false)
      setSuccess(
        `Loan application created at ${formatRateBps(loan.interestRateBps)}% monthly and marked pending.`,
      )
      setPage(1)
      setStatus('all')
      setSearch('')
      setSearchInput('')
      refreshLoans()
    } catch (error) {
      setFormErrors(getServerFieldErrors(error))
      setFormError(getApiErrorMessage(error, 'Unable to create the loan. Try again.'))
    } finally {
      setIsSaving(false)
    }
  }

  const openDetails = async (loan) => {
    setDetailLoan(null)
    setDetailLoading(true)
    setDetailError('')
    setLoanInstallments([])
    setInstallmentSummary(null)
    setInstallmentsError('')
    setInstallmentsLoading(false)
    setPaymentHistory([])
    setPaymentHistoryError('')
    setPaymentHistoryPage(1)
    try {
      const result = await getLoan(loan.id)
      setDetailLoan(result.loan)
    } catch (error) {
      setDetailError(getApiErrorMessage(error, 'Unable to load loan details.'))
    } finally {
      setDetailLoading(false)
    }
  }

  const handleDecision = async (loan, decision) => {
    const verb = decision === 'approve' ? 'approve' : 'reject'
    if (!window.confirm(`Are you sure you want to ${verb} this pending loan?`)) {
      return
    }

    setBusyLoanId(loan.id)
    setDecisionError('')
    setSuccess('')
    try {
      const result =
        decision === 'approve'
          ? await approveLoan(loan.id)
          : await rejectLoan(loan.id)
      if (detailLoan?.id === loan.id) {
        setDetailLoan(result.loan)
      }
      const emailStatus = result.notification?.status
      setSuccess(
        decision === 'approve' && emailStatus === 'FAILED'
          ? `Loan approved. Email notification failed: ${result.notification.lastFailureReason || 'retry it from Reports.'}`
          : decision === 'approve' && emailStatus !== 'SENT'
            ? 'Loan approved. The email notification is queued for delivery.'
            : `Loan ${decision === 'approve' ? 'approved' : 'rejected'}.`,
      )
      refreshLoans()
      setDailyRefreshKey((current) => current + 1)
    } catch (error) {
      setDecisionError(
        getApiErrorMessage(error, `Unable to ${verb} this loan. Refresh and try again.`),
      )
    } finally {
      setBusyLoanId('')
    }
  }

  const openPaymentDialog = () => {
    let idempotencyKey = paymentIdempotencyKey
    if (!idempotencyKey) {
      idempotencyKey = globalThis.crypto?.randomUUID?.() || ''
      setPaymentIdempotencyKey(idempotencyKey)
      setPaymentForm({
        ...initialPaymentForm,
        paymentDate: getLocalDateOnly(),
      })
    }
    setPaymentFormError(
      idempotencyKey ? '' : 'A secure payment submission key is unavailable in this browser.',
    )
    setPaymentFieldError('')
    setPaymentRefreshError('')
    setPaymentResult(null)
    setPaymentOpen(true)
  }

  const closePaymentDialog = () => {
    if (isRecordingPayment) return
    setPaymentOpen(false)
  }

  const handleRecordPayment = async (event) => {
    event.preventDefault()
    const amountCents = parsePrincipalCents(paymentForm.amount.trim())
    setPaymentFieldError('')
    setPaymentFormError('')

    if (!amountCents) {
      setPaymentFieldError('Enter a positive amount with up to two decimal places.')
      return
    }
    if (!installmentSummary || amountCents > installmentSummary.totalOutstandingAmountCents) {
      setPaymentFormError('Payment amount exceeds the remaining loan balance.')
      return
    }
    if (!paymentIdempotencyKey) {
      setPaymentFormError('Unable to create a secure submission key. Reopen this form and try again.')
      return
    }

    setIsRecordingPayment(true)
    let savedPayment
    try {
      const result = await recordPayment({
        loanId: detailLoan.id,
        amountCents,
        paymentDate: paymentForm.paymentDate,
        paymentMethod: paymentForm.paymentMethod,
        referenceNumber: paymentForm.referenceNumber.trim() || undefined,
        notes: paymentForm.notes.trim() || undefined,
        idempotencyKey: paymentIdempotencyKey,
      })
      savedPayment = { ...result.payment, notification: result.notification }
    } catch (error) {
      setPaymentFormError(
        getApiErrorMessage(error, 'Unable to record payment. You can safely retry.'),
      )
    } finally {
      setIsRecordingPayment(false)
    }
    if (!savedPayment) return

    setPaymentResult(savedPayment)
    setPaymentIdempotencyKey('')
    setSuccess(`Payment ${savedPayment.paymentReference} recorded.`)
    setPaymentHistoryPage(1)
    setPaymentHistoryRefreshKey((current) => current + 1)
    setScheduleRefreshKey((current) => current + 1)
    setDailyRefreshKey((current) => current + 1)
    try {
      const refreshedLoan = await getLoan(detailLoan.id)
      setDetailLoan(refreshedLoan.loan)
    } catch (error) {
      setPaymentRefreshError(
        getApiErrorMessage(error, 'Payment was saved, but loan details could not refresh.'),
      )
    }
  }

  const handleDocumentDownload = async (kind, id, reference) => {
    setDocumentError('')
    setDownloadingDocumentId(id)
    try {
      if (kind === 'agreement') {
        await downloadLoanAgreement(id)
      } else {
        await downloadPaymentReceipt(id, reference)
      }
    } catch (error) {
      setDocumentError(
        getApiErrorMessage(error, 'Unable to download this PDF. Try again.'),
      )
    } finally {
      setDownloadingDocumentId('')
    }
  }

  const calculatedTerms = calculateLoanTerms(
    parsePrincipalCents(form.principal.trim()),
    Number(form.durationMonths),
    useGlobalRate
      ? defaultInterestRateBps
      : parseInterestRateBps(customRateInput.trim()),
  )
  const appliedRateBps = useGlobalRate
    ? defaultInterestRateBps
    : parseInterestRateBps(customRateInput.trim())
  const totalPages = Math.max(pagination.totalPages, 1)
  const firstResult =
    pagination.totalCount === 0 ? 0 : (pagination.page - 1) * PAGE_SIZE + 1
  const lastResult = Math.min(pagination.page * PAGE_SIZE, pagination.totalCount)
  const paymentAmountCents = parsePrincipalCents(paymentForm.amount.trim())
  const paymentBalanceCents = installmentSummary?.totalOutstandingAmountCents ?? 0
  const paymentOverdueCents = Number(
    loanInstallments.reduce(
      (total, installment) =>
        installment.status === 'OVERDUE'
          ? total + BigInt(installment.outstandingAmountCents)
          : total,
      0n,
    ),
  )
  const paymentAmountExceedsBalance =
    paymentAmountCents !== null && paymentAmountCents > paymentBalanceCents
  const paymentPreview =
    paymentAmountCents && !paymentAmountExceedsBalance
      ? buildPaymentAllocationPreview(paymentAmountCents, loanInstallments).allocations
      : []

  return (
    <div className="loan-page">
      <header className="loan-page__heading">
        <div>
          <p className="eyebrow">LENDING WORKSPACE</p>
          <h1>Loan management</h1>
          <p>Review applications and track approved loan installments.</p>
        </div>
        <button className="button button--primary loan-add-button" type="button" onClick={openCreateDialog}>
          <Plus size={16} />
          Create loan
        </button>
      </header>

      {success && (
        <p className="loan-alert loan-alert--success" role="status">
          <BadgeCheck size={16} />
          {success}
        </p>
      )}
      {decisionError && (
        <p className="loan-alert loan-alert--error" role="alert">
          <CircleAlert size={16} />
          {decisionError}
        </p>
      )}

      <section className="loan-list-panel loan-daily-panel" aria-label="Daily installment overview">
        <div className="loan-list-panel__top">
          <div>
            <h2>Daily installment overview</h2>
            <p>{collectionPeriod === 'today' ? 'Due today' : 'Past due'}{dailyDate ? ` · ${formatDateOnly(dailyDate)}` : ''}</p>
          </div>
          <button
            className="loan-refresh-button"
            type="button"
            onClick={() => setDailyRefreshKey((current) => current + 1)}
            disabled={dailyLoading}
            aria-label="Refresh daily installments"
            title="Refresh daily installments"
          >
            <RefreshCw size={15} className={dailyLoading ? 'loan-spin' : ''} />
          </button>
        </div>
        <div className="loan-schedule-tabs" role="tablist" aria-label="Installment period">
          <button
            type="button"
            role="tab"
            aria-selected={collectionPeriod === 'today'}
            className={collectionPeriod === 'today' ? 'is-active' : ''}
            onClick={() => setCollectionPeriod('today')}
          >
            <CalendarDays size={14} /> Today
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={collectionPeriod === 'overdue'}
            className={collectionPeriod === 'overdue' ? 'is-active' : ''}
            onClick={() => setCollectionPeriod('overdue')}
          >
            Overdue
          </button>
        </div>
        {dailyError ? (
          <div className="loan-state loan-state--error loan-state--compact" role="alert">
            <CircleAlert size={20} />
            <strong>Couldn’t load installments</strong>
            <span>{dailyError}</span>
            <button className="button button--primary" type="button" onClick={() => setDailyRefreshKey((current) => current + 1)}>Try again</button>
          </div>
        ) : dailyLoading ? (
          <div className="loan-state loan-state--compact" role="status">
            <LoaderCircle size={22} className="loan-spin" />
            <span>Loading installments…</span>
          </div>
        ) : dailyInstallments.length === 0 ? (
          <div className="loan-state loan-state--compact">
            <strong>{collectionPeriod === 'today' ? 'No installments due today' : 'No overdue installments'}</strong>
            <span>{collectionPeriod === 'today' ? 'Approved loan schedules will appear here.' : 'There are no unpaid installments past their due date.'}</span>
          </div>
        ) : (
          <div className="loan-table-wrap">
            <table className="loan-table loan-installment-table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Loan</th>
                  <th scope="col">Installment</th>
                  <th scope="col">Due date</th>
                  <th scope="col">Scheduled</th>
                  <th scope="col">Outstanding</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {dailyInstallments.map((installment) => (
                  <tr key={installment.id}>
                    <td>{installment.customer?.fullName || 'Customer unavailable'}</td>
                    <td>{installment.loan?.id?.slice(-6) || '—'}</td>
                    <td>#{installment.installmentNumber}</td>
                    <td>{formatDateOnly(installment.dueDate)}</td>
                    <td>{formatLkrCents(installment.scheduledAmountCents)}</td>
                    <td>{formatLkrCents(installment.outstandingAmountCents)}</td>
                    <td><span className={`loan-status loan-status--${installment.status.toLowerCase()}`}>{installment.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="loan-list-panel" aria-label="Loan applications">
        <div className="loan-list-panel__top">
          <div>
            <h2>Loan applications</h2>
            <p>{pagination.totalCount} record{pagination.totalCount === 1 ? '' : 's'}</p>
          </div>
          <button
            className="loan-refresh-button"
            type="button"
            onClick={refreshLoans}
            disabled={isLoading}
            aria-label="Refresh loans"
            title="Refresh loans"
          >
            <RefreshCw size={15} className={isLoading ? 'loan-spin' : ''} />
          </button>
        </div>

        <div className="loan-toolbar">
          <form className="loan-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search loans by customer"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search customer name, NIC, or phone"
              maxLength={100}
            />
            {searchInput && (
              <button
                type="button"
                className="loan-search__clear"
                onClick={() => {
                  setSearchInput('')
                  setSearch('')
                  setPage(1)
                }}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
            <button className="loan-search__submit" type="submit">Search</button>
          </form>

          <label className="loan-status-filter">
            <span>Status</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
            >
              <option value="all">All loans</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </label>
        </div>

        {loadError ? (
          <div className="loan-state loan-state--error" role="alert">
            <CircleAlert size={20} />
            <strong>Couldn’t load loans</strong>
            <span>{loadError}</span>
            <button className="button button--primary" type="button" onClick={refreshLoans}>Try again</button>
          </div>
        ) : isLoading ? (
          <div className="loan-state" role="status">
            <LoaderCircle size={23} className="loan-spin" />
            <span>Loading loans…</span>
          </div>
        ) : loans.length === 0 ? (
          <div className="loan-state">
            <strong>{search || status !== 'all' ? 'No matching loans' : 'No loan applications yet'}</strong>
            <span>
              {search || status !== 'all'
                ? 'Try another search or status filter.'
                : 'Create a loan application to get started.'}
            </span>
            {!search && status === 'all' && (
              <button className="button button--primary" type="button" onClick={openCreateDialog}>
                <Plus size={15} />
                Create loan
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="loan-table-wrap">
              <table className="loan-table">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Principal</th>
                    <th scope="col">Term</th>
                    <th scope="col">Rate / month</th>
                    <th scope="col">Interest</th>
                    <th scope="col">Total repayment</th>
                    <th scope="col">Applied</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map((loan) => (
                    <tr key={loan.id}>
                      <td>
                        <button className="loan-customer-link" type="button" onClick={() => openDetails(loan)}>
                          {loan.customer?.fullName || 'Customer unavailable'}
                        </button>
                      </td>
                      <td>{formatLkrCents(loan.principalCents)}</td>
                      <td>{loan.durationMonths} months</td>
                      <td>{formatRateBps(loan.interestRateBps)}%</td>
                      <td>{formatLkrCents(loan.interestCents)}</td>
                      <td className="loan-table__total">{formatLkrCents(loan.totalRepaymentCents)}</td>
                      <td>{formatDate(loan.createdAt)}</td>
                      <td><span className={`loan-status loan-status--${loan.status.toLowerCase()}`}>{loan.status}</span></td>
                      <td>
                        <div className="loan-row-actions">
                          <button type="button" onClick={() => openDetails(loan)} aria-label={`View loan for ${loan.customer?.fullName || 'customer'}`} title="View details">
                            <Eye size={15} />
                          </button>
                          {loan.status === 'PENDING' && (
                            <>
                              <button type="button" className="loan-action--approve" onClick={() => handleDecision(loan, 'approve')} disabled={busyLoanId === loan.id} aria-label="Approve loan" title="Approve loan">Approve</button>
                              <button type="button" className="loan-action--reject" onClick={() => handleDecision(loan, 'reject')} disabled={busyLoanId === loan.id} aria-label="Reject loan" title="Reject loan">Reject</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="loan-pagination">
              <span>Showing {firstResult}–{lastResult} of {pagination.totalCount}</span>
              <div>
                <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || isLoading} aria-label="Previous page">
                  <ArrowLeft size={15} /> Previous
                </button>
                <span>Page {pagination.page} of {totalPages}</span>
                <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages || isLoading} aria-label="Next page">
                  Next <ArrowRight size={15} />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {createOpen && (
        <div className="loan-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeCreateDialog()}>
          <section className="loan-dialog" role="dialog" aria-modal="true" aria-labelledby="loan-create-title">
            <header className="loan-dialog__header">
              <div>
                <p className="eyebrow">NEW APPLICATION</p>
                <h2 id="loan-create-title">Create loan</h2>
              </div>
              <button className="loan-dialog__close" type="button" onClick={closeCreateDialog} disabled={isSaving} aria-label="Close dialog">
                <X size={18} />
              </button>
            </header>
            <form className="loan-form" onSubmit={handleCreate} noValidate>
              {formError && <p className="loan-alert loan-alert--error" role="alert"><CircleAlert size={16} />{formError}</p>}
              <div className="loan-field">
                <span>Find active customer <b>*</b></span>
                <input
                  type="search"
                  value={selectedCustomer ? selectedCustomer.fullName : customerSearch}
                  onChange={(event) => {
                    setSelectedCustomer(null)
                    setCustomerSearch(event.target.value)
                    setForm((current) => ({ ...current, customerId: '' }))
                    setFormErrors((current) => ({ ...current, customerId: '' }))
                  }}
                  placeholder="Search by name, NIC, or phone"
                  autoComplete="off"
                  aria-invalid={Boolean(formErrors.customerId)}
                  disabled={Boolean(selectedCustomer)}
                />
                {selectedCustomer && (
                  <button className="loan-selected-customer" type="button" onClick={() => {
                    setSelectedCustomer(null)
                    setCustomerSearch('')
                    setForm((current) => ({ ...current, customerId: '' }))
                  }}>
                    Change customer
                  </button>
                )}
                {formErrors.customerId && <small>{formErrors.customerId}</small>}
                {customerLoading && <small>Loading active customers…</small>}
                {customerError && <small className="loan-field__error">{customerError}</small>}
                {!selectedCustomer && !customerLoading && !customerError && (
                  <div className="loan-customer-results" role="listbox" aria-label="Active customers">
                    {customerResults.length === 0 ? (
                      <span>{customerSearch ? 'No active customers match this search.' : 'No active customers found.'}</span>
                    ) : customerResults.map((customer) => (
                      <button key={customer.id} type="button" role="option" aria-selected={false} onClick={() => {
                        setSelectedCustomer(customer)
                        setForm((current) => ({ ...current, customerId: customer.id }))
                        setCustomerSearch('')
                      }}>
                        <strong>{customer.fullName}</strong>
                        <span>{customer.nic} · {customer.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="loan-form__grid">
                <label className="loan-field">
                  <span>Principal amount (LKR) <b>*</b></span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.principal}
                    onChange={(event) => {
                      setForm((current) => ({ ...current, principal: event.target.value }))
                      setFormErrors((current) => ({ ...current, principal: '' }))
                    }}
                    placeholder="e.g. 25000.00"
                    maxLength={16}
                    aria-invalid={Boolean(formErrors.principal)}
                  />
                  {formErrors.principal && <small>{formErrors.principal}</small>}
                </label>
                <label className="loan-field">
                  <span>Duration <b>*</b></span>
                  <select
                    value={form.durationMonths}
                    onChange={(event) => setForm((current) => ({ ...current, durationMonths: event.target.value }))}
                  >
                    {LOAN_DURATIONS.map((months) => <option value={months} key={months}>{months} months</option>)}
                  </select>
                </label>
              </div>

              <section className="loan-rate-settings" aria-label="Loan interest rate">
                <h3>Monthly flat interest rate</h3>
                {isLoadingDefaultRate ? (
                  <p className="loan-rate-settings__state" role="status">
                    <LoaderCircle size={14} className="loan-spin" />
                    Loading current global default…
                  </p>
                ) : defaultRateError ? (
                  <div className="loan-rate-settings__error" role="alert">
                    <span>{defaultRateError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsLoadingDefaultRate(true)
                        setDefaultRateError('')
                        setRateRetryKey((current) => current + 1)
                      }}
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <>
                    <label className="loan-rate-toggle">
                      <input
                        type="checkbox"
                        checked={useGlobalRate}
                        onChange={(event) => {
                          const useDefault = event.target.checked
                          setUseGlobalRate(useDefault)
                          if (!useDefault && defaultInterestRateBps !== null) {
                            setCustomRateInput(
                              formatRateBps(defaultInterestRateBps),
                            )
                          }
                          setFormErrors((current) => ({
                            ...current,
                            interestRateBps: '',
                          }))
                        }}
                      />
                      <span>
                        Use global default ({formatRateBps(defaultInterestRateBps)}% per month)
                      </span>
                    </label>
                    {!useGlobalRate && (
                      <label className="loan-field loan-rate-custom">
                        <span>Custom monthly rate <b>*</b></span>
                        <div className="loan-rate-custom__input">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={customRateInput}
                            onChange={(event) => {
                              setCustomRateInput(event.target.value)
                              setFormErrors((current) => ({
                                ...current,
                                interestRateBps: '',
                              }))
                            }}
                            maxLength={6}
                            aria-invalid={Boolean(formErrors.interestRateBps)}
                            aria-describedby="loan-rate-range"
                          />
                          <span>% / month</span>
                        </div>
                        <small id="loan-rate-range">
                          Enter {formatRateBps(MIN_INTEREST_RATE_BPS)}% to{' '}
                          {formatRateBps(MAX_INTEREST_RATE_BPS)}%, up to two decimal places.
                        </small>
                      </label>
                    )}
                    {formErrors.interestRateBps && (
                      <small className="loan-rate-settings__error">
                        {formErrors.interestRateBps}
                      </small>
                    )}
                  </>
                )}
              </section>

              <section className="loan-calculation" aria-label="Repayment calculation preview">
                <h3>
                  Flat interest estimate ·{' '}
                  {appliedRateBps === null
                    ? 'rate unavailable'
                    : `${formatRateBps(appliedRateBps)}% monthly`}
                  {' · '}
                  {useGlobalRate ? 'global default' : 'custom rate'}
                </h3>
                <dl>
                  <div><dt>Principal</dt><dd>{calculatedTerms ? formatLkrCents(calculatedTerms.principalCents) : '—'}</dd></div>
                  <div><dt>Interest</dt><dd>{calculatedTerms ? formatLkrCents(calculatedTerms.interestCents) : '—'}</dd></div>
                  <div><dt>Total repayment</dt><dd>{calculatedTerms ? formatLkrCents(calculatedTerms.totalRepaymentCents) : '—'}</dd></div>
                </dl>
                <p>On approval, repayment is distributed across the shop’s configured collection days for the loan term.</p>
              </section>

              <footer className="loan-dialog__footer">
                <button className="button button--secondary" type="button" onClick={closeCreateDialog} disabled={isSaving}>Cancel</button>
                <button className="button button--primary" type="submit" disabled={isSaving}>
                  {isSaving ? <LoaderCircle size={15} className="loan-spin" /> : <Plus size={15} />}
                  {isSaving ? 'Creating…' : 'Create pending loan'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {(detailLoading || detailError || detailLoan) && (
        <div className="loan-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setDetailLoan(null)}>
          <section className="loan-dialog loan-dialog--details" role="dialog" aria-modal="true" aria-labelledby="loan-detail-title">
            <header className="loan-dialog__header">
              <div>
                <p className="eyebrow">LOAN APPLICATION</p>
                <h2 id="loan-detail-title">Loan details</h2>
              </div>
              <button className="loan-dialog__close" type="button" onClick={() => setDetailLoan(null)} aria-label="Close details">
                <X size={18} />
              </button>
            </header>
            {detailLoading ? (
              <div className="loan-state loan-state--compact" role="status"><LoaderCircle size={22} className="loan-spin" /><span>Loading loan details…</span></div>
            ) : detailError ? (
              <div className="loan-state loan-state--compact loan-state--error" role="alert"><CircleAlert size={20} /><strong>Unable to load loan details</strong><span>{detailError}</span></div>
            ) : detailLoan && (
              <div className="loan-detail">
                <div className="loan-detail__identity">
                  <div><strong>{detailLoan.customer?.fullName || 'Customer unavailable'}</strong><span>{detailLoan.customer?.nic || ''}</span></div>
                  <span className={`loan-status loan-status--${detailLoan.status.toLowerCase()}`}>{detailLoan.status}</span>
                </div>
                <dl className="loan-detail__grid">
                  <div><dt>Principal</dt><dd>{formatLkrCents(detailLoan.principalCents)}</dd></div>
                  <div><dt>Interest rate</dt><dd>{formatRateBps(detailLoan.interestRateBps)}% monthly · flat</dd></div>
                  <div><dt>Duration</dt><dd>{detailLoan.durationMonths} months</dd></div>
                  <div><dt>Interest amount</dt><dd>{formatLkrCents(detailLoan.interestCents)}</dd></div>
                  <div><dt>Total repayment</dt><dd>{formatLkrCents(detailLoan.totalRepaymentCents)}</dd></div>
                  <div><dt>Applied</dt><dd>{formatDate(detailLoan.createdAt)}</dd></div>
                  <div><dt>Decision date</dt><dd>{formatDate(detailLoan.decidedAt)}</dd></div>
                </dl>
                {detailLoan.status === 'APPROVED' && (
                  <div className="loan-detail__actions loan-payment-action">
                    <button
                      className="button button--secondary"
                      type="button"
                      onClick={() => handleDocumentDownload('agreement', detailLoan.id)}
                      disabled={downloadingDocumentId === detailLoan.id}
                    >
                      {downloadingDocumentId === detailLoan.id ? 'Preparing…' : 'Download agreement PDF'}
                    </button>
                    <button
                      className="button button--primary"
                      type="button"
                      onClick={openPaymentDialog}
                      disabled={
                        installmentsLoading
                        || Boolean(installmentsError)
                        || !installmentSummary
                        || installmentSummary.totalOutstandingAmountCents === 0
                      }
                    >
                      <Banknote size={15} />
                      Record payment
                    </button>
                  </div>
                )}
                {documentError && <p className="loan-installment-error" role="alert">{documentError}</p>}
                <section className="loan-installment-section" aria-label="Installment schedule">
                  <div className="loan-installment-section__heading">
                    <h3>Installment schedule</h3>
                    {installmentSummary && (
                      <span>{installmentSummary.installmentCount} installments · {formatLkrCents(installmentSummary.totalScheduledAmountCents)}</span>
                    )}
                  </div>
                  {detailLoan.status !== 'APPROVED' ? (
                    <p className="loan-installment-message">A schedule is generated when this loan is approved.</p>
                  ) : installmentsLoading ? (
                    <div className="loan-state loan-state--compact" role="status">
                      <LoaderCircle size={20} className="loan-spin" />
                      <span>Loading installment schedule…</span>
                    </div>
                  ) : installmentsError ? (
                    <p className="loan-installment-error" role="alert">{installmentsError}</p>
                  ) : loanInstallments.length === 0 ? (
                    <p className="loan-installment-message">No schedule is available for this approved loan. Existing loans are not recalculated automatically.</p>
                  ) : (
                    <div className="loan-table-wrap loan-installment-table-wrap">
                      <table className="loan-table loan-installment-table">
                        <thead>
                          <tr>
                            <th scope="col">#</th>
                            <th scope="col">Due date</th>
                            <th scope="col">Scheduled</th>
                            <th scope="col">Paid</th>
                            <th scope="col">Outstanding</th>
                            <th scope="col">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {loanInstallments.map((installment) => (
                            <tr key={installment.id}>
                              <td>{installment.installmentNumber}</td>
                              <td>{formatDateOnly(installment.dueDate)}</td>
                              <td>{formatLkrCents(installment.scheduledAmountCents)}</td>
                              <td>{formatLkrCents(installment.paidAmountCents)}</td>
                              <td>{formatLkrCents(installment.outstandingAmountCents)}</td>
                              <td><span className={`loan-status loan-status--${installment.status.toLowerCase()}`}>{installment.status}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {detailLoan.status === 'APPROVED' && installmentsError && (
                    <button
                      type="button"
                      className="loan-installment-retry"
                      onClick={async () => {
                        setInstallmentsLoading(true)
                        setInstallmentsError('')
                        try {
                          const schedule = await getLoanInstallments(detailLoan.id)
                          setLoanInstallments(schedule.installments)
                          setInstallmentSummary(schedule.summary)
                        } catch (error) {
                          setInstallmentsError(
                            getApiErrorMessage(error, 'Unable to load the installment schedule.'),
                          )
                        } finally {
                          setInstallmentsLoading(false)
                        }
                      }}
                    >
                      Retry loading schedule
                    </button>
                  )}
                </section>
                {detailLoan.status === 'APPROVED' && (
                  <section className="loan-payment-history" aria-label="Payment history">
                    <div className="loan-installment-section__heading">
                      <h3>Payment history</h3>
                      <span>{paymentHistoryPagination.totalCount} record{paymentHistoryPagination.totalCount === 1 ? '' : 's'}</span>
                    </div>
                    {paymentHistoryError ? (
                      <div className="loan-payment-state loan-payment-state--error" role="alert">
                        <span>{paymentHistoryError}</span>
                        <button
                          type="button"
                          onClick={() => setPaymentHistoryRefreshKey((current) => current + 1)}
                        >
                          Retry
                        </button>
                      </div>
                    ) : paymentHistoryLoading ? (
                      <div className="loan-state loan-state--compact" role="status">
                        <LoaderCircle size={18} className="loan-spin" />
                        <span>Loading payment history…</span>
                      </div>
                    ) : paymentHistory.length === 0 ? (
                      <p className="loan-installment-message">No payments have been recorded for this loan.</p>
                    ) : (
                      <>
                        <div className="loan-table-wrap loan-payment-history__table-wrap">
                          <table className="loan-table loan-payment-history__table">
                            <thead>
                              <tr>
                                <th scope="col">Payment reference</th>
                                <th scope="col">Date</th>
                                <th scope="col">Amount</th>
                                <th scope="col">Method</th>
                                <th scope="col">Allocation summary</th>
                                <th scope="col">Receipt</th>
                              </tr>
                            </thead>
                            <tbody>
                              {paymentHistory.map((payment) => (
                                <tr key={payment.id}>
                                  <td>{payment.paymentReference}</td>
                                  <td>{formatDateOnly(payment.paymentDate)}</td>
                                  <td>{formatLkrCents(payment.amountCents)}</td>
                                  <td>{payment.paymentMethod.replaceAll('_', ' ')}</td>
                                  <td>
                                    {payment.allocations
                                      .map((allocation) => `#${allocation.installmentNumber} ${formatLkrCents(allocation.amountCents)}`)
                                      .join(' · ')}
                                  </td>
                                  <td>
                                    <button
                                      className="button button--secondary"
                                      type="button"
                                      onClick={() => handleDocumentDownload('receipt', payment.id, payment.paymentReference)}
                                      disabled={downloadingDocumentId === payment.id}
                                    >
                                      {downloadingDocumentId === payment.id ? 'Preparing…' : 'PDF'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {paymentHistoryPagination.totalPages > 1 && (
                          <div className="loan-payment-history__pagination">
                            <button
                              type="button"
                              onClick={() => setPaymentHistoryPage((current) => Math.max(1, current - 1))}
                              disabled={paymentHistoryPage <= 1 || paymentHistoryLoading}
                            >
                              Previous
                            </button>
                            <span>Page {paymentHistoryPage} of {paymentHistoryPagination.totalPages}</span>
                            <button
                              type="button"
                              onClick={() => setPaymentHistoryPage((current) => Math.min(paymentHistoryPagination.totalPages, current + 1))}
                              disabled={paymentHistoryPage >= paymentHistoryPagination.totalPages || paymentHistoryLoading}
                            >
                              Next
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                )}
                {detailLoan.status === 'PENDING' && (
                  <div className="loan-detail__actions">
                    <button className="button button--primary" type="button" onClick={() => handleDecision(detailLoan, 'approve')} disabled={busyLoanId === detailLoan.id}>Approve</button>
                    <button className="button button--secondary loan-reject-button" type="button" onClick={() => handleDecision(detailLoan, 'reject')} disabled={busyLoanId === detailLoan.id}>Reject</button>
                  </div>
                )}

                {paymentOpen && detailLoan && (
                  <div
                    className="loan-dialog-backdrop loan-payment-backdrop"
                    onMouseDown={(event) => event.target === event.currentTarget && closePaymentDialog()}
                  >
                    <section
                      className="loan-dialog loan-dialog--payment"
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="loan-payment-title"
                    >
                      <header className="loan-dialog__header">
                        <div>
                          <p className="eyebrow">APPROVED LOAN · {detailLoan.customer?.fullName || 'Customer'}</p>
                          <h2 id="loan-payment-title">{paymentResult ? 'Payment recorded' : 'Record payment'}</h2>
                        </div>
                        <button
                          className="loan-dialog__close"
                          type="button"
                          onClick={closePaymentDialog}
                          disabled={isRecordingPayment}
                          aria-label="Close payment dialog"
                        >
                          <X size={18} />
                        </button>
                      </header>
                      <div className="loan-payment-content">
                        {paymentResult ? (
                          <section className="loan-payment-success" aria-label="Payment receipt details">
                            <p className="loan-payment-success__reference">
                              Payment reference <strong>{paymentResult.paymentReference}</strong>
                            </p>
                            {paymentResult.notification?.deliveryStatus === 'FAILED' && (
                              <p className="loan-installment-error" role="status">
                                Payment saved; email delivery failed: {paymentResult.notification.lastFailureReason || 'retry it from Reports.'}
                              </p>
                            )}
                            {paymentResult.notification?.deliveryStatus === 'PENDING' && (
                              <p className="loan-payment-message" role="status">Payment saved; confirmation email is queued for delivery.</p>
                            )}
                            <dl className="loan-payment-summary">
                              <div><dt>Customer</dt><dd>{paymentResult.customer?.fullName || detailLoan.customer?.fullName}</dd></div>
                              <div><dt>Loan</dt><dd>{paymentResult.loan?.id || detailLoan.id}</dd></div>
                              <div><dt>Payment date</dt><dd>{formatDateOnly(paymentResult.paymentDate)}</dd></div>
                              <div><dt>Amount received</dt><dd>{formatLkrCents(paymentResult.amountCents)}</dd></div>
                              <div><dt>Method</dt><dd>{paymentResult.paymentMethod.replaceAll('_', ' ')}</dd></div>
                              <div><dt>Remaining loan balance</dt><dd>{formatLkrCents(paymentResult.remainingLoanBalanceCents)}</dd></div>
                            </dl>
                            <h3>Allocation details</h3>
                            <div className="loan-payment-result-allocations">
                              {paymentResult.allocations.map((allocation) => (
                                <div key={allocation.installmentId}>
                                  <span>
                                    Installment #{allocation.installmentNumber} · {formatDateOnly(allocation.dueDate)}
                                  </span>
                                  <strong>{formatLkrCents(allocation.amountCents)}</strong>
                                </div>
                              ))}
                            </div>
                            {paymentRefreshError && (
                              <p className="loan-installment-error" role="alert">{paymentRefreshError}</p>
                            )}
                            {documentError && <p className="loan-installment-error" role="alert">{documentError}</p>}
                            <footer className="loan-dialog__footer">
                              <button
                                className="button button--secondary"
                                type="button"
                                onClick={() => handleDocumentDownload('receipt', paymentResult.id, paymentResult.paymentReference)}
                                disabled={downloadingDocumentId === paymentResult.id}
                              >
                                {downloadingDocumentId === paymentResult.id ? 'Preparing receipt…' : 'Download receipt PDF'}
                              </button>
                              <button className="button button--primary" type="button" onClick={closePaymentDialog}>
                                Done
                              </button>
                            </footer>
                          </section>
                        ) : (
                          <>
                            {paymentFormError && (
                              <p className="loan-alert loan-alert--error" role="alert">
                                <CircleAlert size={16} />
                                {paymentFormError}
                              </p>
                            )}
                            <div className="loan-payment-summary" aria-label="Loan payment summary">
                              <div><dt>Total repayment</dt><dd>{formatLkrCents(detailLoan.totalRepaymentCents)}</dd></div>
                              <div>
                                <dt>Total paid</dt>
                                <dd>{formatLkrCents(Number(BigInt(detailLoan.totalRepaymentCents) - BigInt(paymentBalanceCents)))}</dd>
                              </div>
                              <div><dt>Remaining balance</dt><dd>{formatLkrCents(paymentBalanceCents)}</dd></div>
                              <div><dt>Overdue amount</dt><dd>{formatLkrCents(paymentOverdueCents)}</dd></div>
                              <div>
                                <dt>Outstanding installments</dt>
                                <dd>{loanInstallments.filter((installment) => installment.outstandingAmountCents > 0).length}</dd>
                              </div>
                            </div>
                            <form className="loan-payment-form" onSubmit={handleRecordPayment} noValidate>
                              <label className="loan-field">
                                <span>Payment amount (LKR) <b>*</b></span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={paymentForm.amount}
                                  onChange={(event) => {
                                    setPaymentForm((current) => ({ ...current, amount: event.target.value }))
                                    setPaymentFieldError('')
                                    setPaymentFormError('')
                                  }}
                                  placeholder="e.g. 500.00"
                                  maxLength={16}
                                  aria-invalid={Boolean(paymentFieldError || paymentAmountExceedsBalance)}
                                  required
                                />
                                {paymentFieldError && <small>{paymentFieldError}</small>}
                                {paymentAmountExceedsBalance && (
                                  <small className="loan-field__error">
                                    Amount exceeds the remaining balance of {formatLkrCents(paymentBalanceCents)}.
                                  </small>
                                )}
                              </label>
                              <div className="loan-form__grid">
                                <label className="loan-field">
                                  <span>Payment date <b>*</b></span>
                                  <input
                                    type="date"
                                    value={paymentForm.paymentDate}
                                    onChange={(event) => setPaymentForm((current) => ({ ...current, paymentDate: event.target.value }))}
                                    required
                                  />
                                </label>
                                <label className="loan-field">
                                  <span>Payment method <b>*</b></span>
                                  <select
                                    value={paymentForm.paymentMethod}
                                    onChange={(event) => setPaymentForm((current) => ({ ...current, paymentMethod: event.target.value }))}
                                  >
                                    <option value="CASH">Cash</option>
                                    <option value="BANK_TRANSFER">Bank transfer</option>
                                    <option value="CARD">Card</option>
                                    <option value="OTHER">Other</option>
                                  </select>
                                </label>
                              </div>
                              <label className="loan-field">
                                <span>Transaction/reference number</span>
                                <input
                                  type="text"
                                  value={paymentForm.referenceNumber}
                                  onChange={(event) => setPaymentForm((current) => ({ ...current, referenceNumber: event.target.value }))}
                                  maxLength={120}
                                  autoComplete="off"
                                />
                              </label>
                              <label className="loan-field">
                                <span>Notes</span>
                                <textarea
                                  value={paymentForm.notes}
                                  onChange={(event) => setPaymentForm((current) => ({ ...current, notes: event.target.value }))}
                                  maxLength={500}
                                  rows={3}
                                />
                              </label>
                              {paymentPreview.length > 0 && (
                                <section className="loan-payment-preview" aria-label="Expected allocation preview">
                                  <h3>Expected allocation · oldest installment first</h3>
                                  {paymentPreview.map((allocation) => (
                                    <div key={allocation.installmentNumber}>
                                      <span>Installment #{allocation.installmentNumber} · {formatDateOnly(allocation.dueDate)}</span>
                                      <strong>{formatLkrCents(allocation.amountCents)}</strong>
                                    </div>
                                  ))}
                                </section>
                              )}
                              {paymentRefreshError && (
                                <p className="loan-installment-error" role="alert">{paymentRefreshError}</p>
                              )}
                              <footer className="loan-dialog__footer">
                                <button
                                  className="button button--secondary"
                                  type="button"
                                  onClick={closePaymentDialog}
                                  disabled={isRecordingPayment}
                                >
                                  Cancel
                                </button>
                                <button
                                  className="button button--primary"
                                  type="submit"
                                  disabled={
                                    isRecordingPayment
                                    || !paymentIdempotencyKey
                                    || !installmentSummary
                                    || paymentAmountExceedsBalance
                                  }
                                >
                                  {isRecordingPayment ? <LoaderCircle size={15} className="loan-spin" /> : <Banknote size={15} />}
                                  {isRecordingPayment ? 'Recording…' : 'Record payment'}
                                </button>
                              </footer>
                            </form>
                          </>
                        )}
                      </div>
                    </section>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default LoanManagementPage
