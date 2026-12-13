import {
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CircleAlert,
  ClipboardList,
  CreditCard,
  Gem,
  HandCoins,
  LoaderCircle,
  Plus,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Link } from 'react-router-dom'
import { listCustomers } from '../services/customerService.js'
import { listPayments } from '../services/paymentService.js'
import { getReport } from '../services/reportService.js'
import { getApiErrorMessage } from '../services/apiErrors.js'
import { getWeeklyCollectionData } from './adminDashboardUtils.js'

const money = (cents = 0) => {
  const amount = typeof cents === 'bigint' ? cents : BigInt(cents || 0)
  const rupees = amount / 100n
  const remainder = (amount % 100n).toString().padStart(2, '0')
  return `LKR ${new Intl.NumberFormat('en-LK').format(rupees)}.${remainder}`
}

const formatDate = (date) => {
  if (!date) return '—'
  return new Intl.DateTimeFormat('en-LK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`))
}

const formatAxisAmount = (value) => {
  const cents = Number(value)
  return money(Number.isFinite(cents) ? Math.round(cents) : 0).replace(
    'LKR ',
    '',
  )
}

const summaryCards = [
  {
    Icon: UsersRound,
    label: 'Total customers',
    getValue: (dashboard) =>
      new Intl.NumberFormat('en-LK').format(dashboard.customerCount),
    detail: 'Customer records',
  },
  {
    Icon: HandCoins,
    label: 'Approved loans',
    getValue: (dashboard) =>
      new Intl.NumberFormat('en-LK').format(dashboard.approvedLoans),
    detail: 'Approved loan accounts',
  },
  {
    Icon: Banknote,
    label: 'Total collections',
    getValue: (dashboard) => money(dashboard.collectedCents),
    detail: 'All recorded payments',
  },
  {
    Icon: CreditCard,
    label: 'Outstanding balance',
    getValue: (dashboard) => money(dashboard.remainingBalanceCents),
    detail: 'Remaining approved loan balance',
  },
]

const quickActions = [
  {
    Icon: Plus,
    title: 'Add customer',
    description: 'Open customer directory',
    to: '/admin/customers?new=1',
  },
  {
    Icon: HandCoins,
    title: 'Create loan',
    description: 'Open loan management',
    to: '/admin/loans',
  },
  {
    Icon: Banknote,
    title: 'Record payment',
    description: 'Choose an approved loan',
    to: '/admin/loans',
  },
  {
    Icon: ClipboardList,
    title: 'View reports',
    description: 'Open collection reports',
    to: '/admin/reports',
  },
]

function AdminDashboardPage() {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    const loadDashboard = async () => {
      setLoading(true)
      setError('')
      setDashboard(null)
      try {
        const [customerResult, paymentResult, loanReport, monthlyReport] =
          await Promise.all([
            listCustomers(
              { page: 1, limit: 1, status: 'all' },
              { signal: controller.signal },
            ),
            listPayments(
              { page: 1, limit: 5 },
              { signal: controller.signal },
            ),
            getReport('loans', {}, { signal: controller.signal }),
            getReport('monthly', {}, { signal: controller.signal }),
          ])

        if (active) {
          setDashboard({
            customerCount: customerResult.pagination.totalCount,
            approvedLoans: loanReport.approvedLoans,
            collectedCents: loanReport.collectedCents,
            remainingBalanceCents: loanReport.remainingBalanceCents,
            payments: paymentResult.payments,
            weeklyCollectionData: getWeeklyCollectionData(
              monthlyReport.date,
              monthlyReport.weeklyBreakdown,
            ),
            reportDate: monthlyReport.date,
          })
        }
      } catch (requestError) {
        if (active) {
          setError(
            getApiErrorMessage(
              requestError,
              'Unable to load dashboard data. Please try again.',
            ),
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadDashboard()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  const weeklyTotalCents = useMemo(
    () =>
      dashboard?.weeklyCollectionData.reduce(
        (total, item) => total + item.amountCents,
        0,
      ) || 0,
    [dashboard],
  )

  const dataStatus = loading
    ? 'LOADING BUSINESS DATA'
    : error
      ? 'BUSINESS DATA UNAVAILABLE'
      : 'LIVE BUSINESS DATA'

  return (
    <div className="admin-dashboard">
      <section className="admin-dashboard__heading">
        <div>
          <p className="eyebrow">ADMIN WORKSPACE</p>
          <h1>Dashboard overview</h1>
          <p>A clear view of customers, lending, and daily collections.</p>
        </div>
        <div className="admin-dashboard__heading-actions">
          {dashboard && (
            <span className="admin-dashboard__updated">
              Updated {formatDate(dashboard.reportDate)}
            </span>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Refresh dashboard data"
            title="Refresh dashboard data"
            disabled={loading}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            {loading ? (
              <LoaderCircle className="icon-spin" size={16} />
            ) : (
              <RefreshCw size={16} />
            )}
          </button>
          <span className={`data-status${error ? ' data-status--error' : ''}`}>
            <span className="data-status__dot" />
            {dataStatus}
          </span>
        </div>
      </section>

      {error && (
        <div className="data-notice" role="alert">
          <span className="data-notice__icon">
            <CircleAlert size={18} />
          </span>
          <div className="admin-dashboard__error-copy">
            <strong>Dashboard details could not be loaded</strong>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            {loading ? (
              <LoaderCircle className="icon-spin" size={15} />
            ) : (
              <RefreshCw size={15} />
            )}
            Retry
          </button>
        </div>
      )}

      <section className="summary-grid" aria-label="Business summary">
        {summaryCards.map(({ Icon, label, getValue, detail }) => (
          <article className="summary-card" key={label}>
            <div className="summary-card__top">
              <span className="summary-card__icon">
                <Icon size={18} strokeWidth={1.8} />
              </span>
              <span
                className={
                  dashboard
                    ? 'summary-card__availability'
                    : 'summary-card__unavailable'
                }
              >
                {dashboard ? 'Live' : loading ? 'Loading' : 'Unavailable'}
              </span>
            </div>
            <p className="summary-card__label">{label}</p>
            <p className="summary-card__value">
              {dashboard ? getValue(dashboard) : loading ? '…' : '—'}
            </p>
            <p className="summary-card__detail">
              {dashboard ? detail : loading ? 'Loading business data' : 'Data unavailable'}
            </p>
          </article>
        ))}
      </section>

      <section className="dashboard-panels" aria-label="Collections and payments">
        <article className="dashboard-panel collection-panel">
          <div className="dashboard-panel__heading">
            <div>
              <p className="eyebrow">COLLECTIONS</p>
              <h2>Collection overview</h2>
              <p className="dashboard-panel__description">
                Daily collections over the last seven days
              </p>
            </div>
            <span className="period-label">
              <CalendarDays size={14} />
              Last 7 days
            </span>
          </div>

          <div className="collection-chart">
            {dashboard && weeklyTotalCents > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dashboard.weeklyCollectionData}>
                  <defs>
                    <linearGradient
                      id="collectionFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor="#b99155" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#b99155" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#f0eeeb" strokeDasharray="3 5" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tickFormatter={formatAxisAmount}
                  />
                  <Tooltip
                    formatter={(value) => [money(value), 'Collected']}
                    labelFormatter={(label) => label}
                  />
                  <Area
                    type="monotone"
                    dataKey="amountCents"
                    stroke="#9a7744"
                    strokeWidth={2}
                    fill="url(#collectionFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
            {!loading && dashboard && weeklyTotalCents === 0 && (
              <div className="chart-empty-state">
                <span className="chart-empty-state__icon">
                  <Gem size={18} />
                </span>
                <strong>No collections in the last seven days</strong>
                <span>Collection totals will appear here after payments are recorded.</span>
              </div>
            )}
            {loading && (
              <div className="chart-empty-state" role="status">
                <LoaderCircle className="icon-spin" size={20} />
                <strong>Loading collection data</strong>
              </div>
            )}
          </div>
        </article>

        <article className="dashboard-panel payments-panel">
          <div className="dashboard-panel__heading">
            <div>
              <p className="eyebrow">LATEST ACTIVITY</p>
              <h2>Recent payments</h2>
            </div>
            <span className="panel-count">
              {dashboard ? dashboard.payments.length : '—'}
            </span>
          </div>

          <div className="payments-table-wrap">
            <table className="payments-table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Date</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Method</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td className="payments-empty" colSpan={4}>
                      <LoaderCircle className="icon-spin" size={20} />
                      <strong>Loading recent payments</strong>
                    </td>
                  </tr>
                ) : dashboard?.payments.length ? (
                  dashboard.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.customer?.fullName || 'Customer unavailable'}</td>
                      <td>{formatDate(payment.paymentDate)}</td>
                      <td>{money(payment.amountCents)}</td>
                      <td>{payment.paymentMethod.replaceAll('_', ' ')}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="payments-empty" colSpan={4}>
                      <span className="payments-empty__icon">
                        <Banknote size={18} />
                      </span>
                      <strong>No payment records yet</strong>
                      <span>Payments will appear here after they are recorded.</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="quick-actions">
        <div className="quick-actions__heading">
          <div>
            <p className="eyebrow">GET STARTED</p>
            <h2>Quick actions</h2>
          </div>
          <span>Shortcuts to common management tasks</span>
        </div>
        <div className="quick-actions__grid">
          {quickActions.map(({ Icon, title, description, to }) => (
            <Link className="quick-action" to={to} key={title}>
              <span className="quick-action__icon">
                <Icon size={17} />
              </span>
              <span className="quick-action__copy">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <ArrowUpRight size={15} className="quick-action__arrow" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}

export default AdminDashboardPage
