import {
  AlertCircle,
  Download,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { listCollectors } from '../services/collectorService.js'
import { getApiErrorMessage } from '../services/apiErrors.js'
import {
  downloadReport,
  getReport,
  listNotifications,
  retryNotification,
} from '../services/reportService.js'
import './ReportsPage.css'

const REPORT_TYPES = [
  { id: 'daily', label: 'Daily collection' },
  { id: 'monthly', label: 'Monthly collection' },
  { id: 'loans', label: 'Loans' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'collectors', label: 'Collector performance' },
]

const money = (cents = 0) => {
  const amount = typeof cents === 'bigint' ? cents : BigInt(cents || 0)
  const rupees = amount / 100n
  const remainder = (amount % 100n).toString().padStart(2, '0')
  return `LKR ${new Intl.NumberFormat('en-LK').format(rupees)}.${remainder}`
}

const reportTitle = (type) =>
  REPORT_TYPES.find((item) => item.id === type)?.label || 'Report'

function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedType = searchParams.get('report')
  const type = REPORT_TYPES.some((item) => item.id === requestedType)
    ? requestedType
    : 'daily'
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [collectorId, setCollectorId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [dailyDate, setDailyDate] = useState('')
  const [month, setMonth] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [loanStatus, setLoanStatus] = useState('')
  const [overduePage, setOverduePage] = useState(1)
  const [collectors, setCollectors] = useState([])
  const [collectorLoadError, setCollectorLoadError] = useState('')
  const [notifications, setNotifications] = useState([])
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationLoading, setNotificationLoading] = useState(true)
  const [retryingId, setRetryingId] = useState('')
  const [notificationSuccess, setNotificationSuccess] = useState('')

  const reportParams = useMemo(() => {
    const params = {}
    if (collectorId && ['daily', 'monthly', 'overdue', 'collectors'].includes(type)) {
      params.collectorId = collectorId
    }
    if (paymentMethod && ['daily', 'monthly'].includes(type)) {
      params.paymentMethod = paymentMethod
    }
    if (type === 'daily' && dailyDate) params.date = dailyDate
    if (type === 'monthly' && month) params.month = month
    if (type === 'loans') {
      if (fromDate) params.fromDate = fromDate
      if (toDate) params.toDate = toDate
      if (loanStatus) params.loanStatus = loanStatus
    }
    if (type === 'overdue') {
      params.page = overduePage
      params.limit = 25
    }
    return params
  }, [
    collectorId,
    dailyDate,
    fromDate,
    loanStatus,
    month,
    overduePage,
    paymentMethod,
    toDate,
    type,
  ])

  const loadNotifications = useCallback(async () => {
    setNotificationLoading(true)
    setNotificationsError('')
    try {
      const result = await listNotifications({ limit: 20 })
      setNotifications(result.notifications)
    } catch (requestError) {
      setNotificationsError(
        getApiErrorMessage(requestError, 'Unable to load email delivery status.'),
      )
    } finally {
      setNotificationLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const loadReport = async () => {
      setLoading(true)
      setError('')
      setReport(null)
      try {
        const result = await getReport(type, reportParams, {
          signal: controller.signal,
        })
        if (active) {
          setReport(result)
          if (type === 'daily' && !dailyDate) setDailyDate(result.date)
          if (type === 'monthly' && !month) setMonth(result.month)
        }
      } catch (requestError) {
        if (active && requestError.name !== 'CanceledError') {
          setError(getApiErrorMessage(requestError, 'Unable to load report data.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadReport()
    return () => {
      active = false
      controller.abort()
    }
  }, [dailyDate, month, reportParams, type])

  useEffect(() => {
    let active = true
    const loadCollectors = async () => {
      try {
        const result = await listCollectors({ limit: 100, status: 'all' })
        if (active) {
          setCollectors(result.collectors)
          setCollectorLoadError('')
        }
      } catch (requestError) {
        if (active) {
          setCollectorLoadError(
            getApiErrorMessage(requestError, 'Unable to load collector filters.'),
          )
        }
      }
    }
    loadCollectors()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => loadNotifications(), 0)
    return () => window.clearTimeout(timer)
  }, [loadNotifications])

  const handleExport = async () => {
    setExporting(true)
    setError('')
    try {
      const pdf = await downloadReport(type, {
        ...reportParams,
        ...(type === 'overdue' ? { limit: 100 } : {}),
      })
      const url = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = url
      link.download = `${type}-report.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to export this report.'))
    } finally {
      setExporting(false)
    }
  }

  const handleRetry = async (id) => {
    setRetryingId(id)
    setNotificationSuccess('')
    setNotificationsError('')
    try {
      const result = await retryNotification(id)
      setNotificationSuccess(
        result.notification.deliveryStatus === 'SENT'
          ? 'Notification delivered.'
          : `Notification status: ${result.notification.deliveryStatus}.`,
      )
      await loadNotifications()
    } catch (requestError) {
      setNotificationsError(
        getApiErrorMessage(requestError, 'Unable to retry this notification.'),
      )
    } finally {
      setRetryingId('')
    }
  }

  const cards = useMemo(() => {
    if (!report) return []
    if (type === 'daily' || type === 'monthly') {
      return [
        ['Actually collected', money(report.amountCents)],
        ['Payments', report.paymentCount],
        ['Customers paid', report.customerCount],
        ['Scheduled outstanding', money(report.outstandingScheduledAmountCents)],
        ['Overdue balance', money(report.overdueAmountCents)],
      ]
    }
    if (type === 'loans') {
      return [
        ['Total loans', report.totalLoans],
        ['Pending approvals', report.pendingApprovals],
        ['Approved', report.approvedLoans],
        ['Rejected', report.rejectedLoans],
        ['Principal issued', money(report.principalIssuedCents)],
        ['Expected repayment', money(report.expectedRepaymentCents)],
        ['Collected', money(report.collectedCents)],
        ['Remaining balance', money(report.remainingBalanceCents)],
      ]
    }
    if (type === 'overdue') {
      return [
        ['Overdue installments', report.installmentCount],
        ['Overdue amount', money(report.overdueAmountCents)],
        ['Customer / loan rows', report.totalCount],
      ]
    }
    return [
      ['Collectors', report.rows.length],
      ['Assigned customers', report.rows.reduce((sum, item) => sum + item.assignedCustomersCount, 0)],
      ['Monthly collections', money(report.rows.reduce((sum, item) => sum + BigInt(item.monthlyCollectionCents), 0n))],
    ]
  }, [report, type])

  const renderRows = () => {
    if (!report) return null
    if (type === 'daily') {
      const rows = [
        ...report.paymentMethods.map((item) => ({
          group: `Method: ${item.paymentMethod}`,
          count: item.paymentCount,
          amount: item.amountCents,
        })),
        ...report.collectors.map((item) => ({
          group: `Collector: ${item.collectorName}`,
          count: item.paymentCount,
          amount: item.amountCents,
        })),
      ]
      return (
        <ReportTable
          headers={['Breakdown', 'Payments', 'Collected']}
          rows={rows.map((item) => [item.group, item.count, money(item.amount)])}
        />
      )
    }
    if (type === 'monthly') {
      return (
        <ReportTable
          headers={['Date', 'Payments', 'Collected']}
          rows={report.dailyBreakdown.map((item) => [
            item.date,
            item.paymentCount,
            money(item.amountCents),
          ])}
        />
      )
    }
    if (type === 'loans') {
      return (
        <ReportTable
          headers={['Status', 'Count']}
          rows={[
            ['Pending approvals', report.pendingApprovals],
            ['Approved', report.approvedLoans],
            ['Rejected', report.rejectedLoans],
          ]}
        />
      )
    }
    if (type === 'overdue') {
      return (
        <>
          <ReportTable
            headers={['Customer', 'Phone', 'Loan', 'Overdue installments', 'Amount', 'Oldest due', 'Collector']}
            rows={report.rows.map((item) => [
              item.customerName,
              item.customerPhone,
              item.loanReference,
              item.installmentCount,
              money(item.overdueAmountCents),
              item.oldestOverdueDate,
              item.collectorName || 'Unassigned',
            ])}
          />
          {report.pagination.totalPages > 1 && (
            <div className="reports-pagination">
              <span>Page {report.pagination.page} of {report.pagination.totalPages}</span>
              <button
                type="button"
                className="button button--secondary"
                disabled={overduePage <= 1 || loading}
                onClick={() => setOverduePage((page) => page - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="button button--secondary"
                disabled={overduePage >= report.pagination.totalPages || loading}
                onClick={() => setOverduePage((page) => page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )
    }
    return (
      <ReportTable
        headers={['Collector', 'Status', 'Customers', 'Payments', 'Collected total', 'Today', 'This month', 'Assigned outstanding']}
        rows={report.rows.map((item) => [
          item.collectorName,
          item.isActive ? 'Active' : 'Inactive',
          item.assignedCustomersCount,
          item.successfulPayments,
          money(item.totalCollectedCents),
          money(item.todaysCollectionCents),
          money(item.monthlyCollectionCents),
          money(item.outstandingAssignedCents),
        ])}
      />
    )
  }

  return (
    <div className="reports-page">
      <header className="reports-page__header">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h1>Reports & email delivery</h1>
          <p>Financial summaries use saved payments and installment balances.</p>
        </div>
        <button
          type="button"
          className="button button--primary"
          onClick={handleExport}
          disabled={loading || exporting || !report}
        >
          {exporting ? <LoaderCircle className="icon-spin" size={16} /> : <Download size={16} />}
          Export PDF
        </button>
      </header>

      <section className="reports-panel">
        <div className="reports-tabs" role="tablist" aria-label="Report type">
          {REPORT_TYPES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={type === item.id}
              className={type === item.id ? 'reports-tab reports-tab--active' : 'reports-tab'}
              onClick={() => {
                setSearchParams((currentParams) => {
                  const nextParams = new URLSearchParams(currentParams)
                  if (item.id === 'daily') {
                    nextParams.delete('report')
                  } else {
                    nextParams.set('report', item.id)
                  }
                  return nextParams
                })
                setOverduePage(1)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="reports-filters">
          {type === 'daily' && (
            <label>Date<input type="date" value={dailyDate} onChange={(event) => setDailyDate(event.target.value)} /></label>
          )}
          {['monthly', 'collectors'].includes(type) && (
            <label>Month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          )}
          {type === 'loans' && (
            <>
              <label>Created from<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
              <label>Created to<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
              <label>Loan status<select value={loanStatus} onChange={(event) => setLoanStatus(event.target.value)}><option value="">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select></label>
            </>
          )}
          {['daily', 'monthly'].includes(type) && (
            <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="">All methods</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CARD">Card</option><option value="OTHER">Other</option></select></label>
          )}
          {['daily', 'monthly', 'overdue', 'collectors'].includes(type) && (
            <label>Collector<select value={collectorId} onChange={(event) => { setCollectorId(event.target.value); setOverduePage(1) }}><option value="">All collectors</option>{collectors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          )}
          <span className="reports-filter-context">{report ? report.date || report.month || 'Selected filters' : 'Choose filters'}</span>
        </div>
        {error && <p className="reports-error" role="alert"><AlertCircle size={16} />{error}</p>}
        {collectorLoadError && <p className="reports-error" role="alert">{collectorLoadError}</p>}
        {loading ? (
          <div className="reports-state" role="status"><LoaderCircle className="icon-spin" /> Loading {reportTitle(type).toLowerCase()} report…</div>
        ) : !report ? (
          <div className="reports-state">No report data is available.</div>
        ) : (
          <>
            <div className="reports-summary">
              {cards.map(([label, value]) => (
                <article className="reports-summary__card" key={label}>
                  <span>{label}</span><strong>{value}</strong>
                </article>
              ))}
            </div>
            <div className="reports-table-wrap">
              <h2>{reportTitle(type)} breakdown</h2>
              {renderRows()}
              {type === 'monthly' && (
                <div className="reports-extra-breakdowns">
                  <Breakdown title="Payment method" headers={['Method', 'Payments', 'Amount']} rows={report.paymentMethods.map((item) => [item.paymentMethod, item.paymentCount, money(item.amountCents)])} />
                  <Breakdown title="Collector totals" headers={['Collector', 'Payments', 'Amount']} rows={report.collectors.map((item) => [item.collectorName, item.paymentCount, money(item.amountCents)])} />
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <section className="reports-panel">
        <div className="reports-section-heading">
          <div><p className="eyebrow">OUTBOX</p><h2>Email delivery status</h2></div>
          <button type="button" className="button button--secondary" onClick={loadNotifications} disabled={notificationLoading}><RefreshCw size={15} /> Refresh</button>
        </div>
        <p className="reports-help">Email is sent after the loan approval or payment transaction commits. Failed or pending messages can be retried here.</p>
        {notificationSuccess && <p className="reports-success" role="status">{notificationSuccess}</p>}
        {notificationsError && <p className="reports-error" role="alert">{notificationsError}</p>}
        {notificationLoading ? (
          <div className="reports-state" role="status"><LoaderCircle className="icon-spin" /> Loading delivery statuses…</div>
        ) : notifications.length === 0 ? (
          <div className="reports-state">No notification events have been queued.</div>
        ) : (
          <div className="reports-table-wrap">
            <ReportTable
              headers={['Notification', 'Customer', 'Status', 'Attempts', 'Last error', 'Created', 'Action']}
              rows={notifications.map((item) => [
                item.type.replaceAll('_', ' '),
                item.customer?.fullName || 'Customer unavailable',
                item.deliveryStatus,
                item.attempts,
                item.lastFailureReason || '—',
                new Date(item.createdAt).toLocaleString(),
                ['PENDING', 'FAILED'].includes(item.deliveryStatus) ||
                (item.deliveryStatus === 'PROCESSING' &&
                  item.leaseExpiresAt &&
                  new Date(item.leaseExpiresAt) <= new Date()) ? (
                  <button key={item.id} type="button" className="button button--secondary" disabled={retryingId === item.id} onClick={() => handleRetry(item.id)}>
                    {retryingId === item.id ? 'Retrying…' : 'Retry'}
                  </button>
                ) : '—',
              ])}
            />
          </div>
        )}
      </section>
    </div>
  )
}

function ReportTable({ headers, rows }) {
  if (!rows.length) return <div className="reports-state">No records match the selected filters.</div>
  return (
    <div className="reports-table-scroll">
      <table className="reports-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => (
          <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function Breakdown({ title, headers, rows }) {
  return (
    <div className="reports-table-wrap">
      <h3>{title}</h3>
      <ReportTable headers={headers} rows={rows} />
    </div>
  )
}

export default ReportsPage
