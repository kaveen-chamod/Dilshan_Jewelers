import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  LoaderCircle,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/authState.js'
import { getApiErrorMessage } from '../services/apiErrors.js'
import { getCollectorDashboard } from '../services/collectorService.js'
import './CollectorPages.css'

const formatMoney = (cents) =>
  new Intl.NumberFormat('en-LK', {
    style: 'currency',
    currency: 'LKR',
    minimumFractionDigits: 2,
  }).format((cents || 0) / 100)

function CollectorDashboardPage() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await getCollectorDashboard())
    } catch (requestError) {
      setError(
        getApiErrorMessage(
          requestError,
          'Unable to load your collection dashboard.',
        ),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0)
    const refresh = () => load()
    window.addEventListener('collector-data-updated', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('collector-data-updated', refresh)
    }
  }, [load])

  const summary = data?.summary
  const cards = [
    { Icon: UsersRound, label: 'Assigned customers', value: summary?.assignedCustomersCount ?? '—', type: 'number' },
    { Icon: CalendarDays, label: "Today's scheduled", value: summary ? formatMoney(summary.todayScheduledCents) : '—' },
    { Icon: Banknote, label: "Collected today", value: summary ? formatMoney(summary.todayCollectedCents) : '—' },
    { Icon: Banknote, label: "Remaining today", value: summary ? formatMoney(summary.todayRemainingCents) : '—' },
    { Icon: AlertCircle, label: 'Overdue installments', value: summary?.overdueInstallmentCount ?? '—', type: 'number' },
    { Icon: AlertCircle, label: 'Overdue amount', value: summary ? formatMoney(summary.overdueAmountCents) : '—' },
  ]

  return (
    <div className="collector-workspace">
      <header className="collector-workspace__heading">
        <div>
          <p className="eyebrow">COLLECTION WORKSPACE · {data?.date || ''}</p>
          <h1>Good day, {user.name}</h1>
          <p>Your dashboard shows collection activity for your active assigned customers.</p>
        </div>
        <div className="collector-workspace__heading-actions">
          <Link className="button button--secondary" to="/collector/customers">
            <UsersRound size={15} /> Assigned customers
          </Link>
          <button className="collector-refresh" type="button" onClick={load} disabled={loading} aria-label="Refresh dashboard">
            <RefreshCw size={16} className={loading ? 'icon-spin' : ''} />
          </button>
        </div>
      </header>

      {error && (
        <div className="collector-dashboard-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load}>Try again</button>
        </div>
      )}

      {loading && !data ? (
        <div className="collector-page-state" role="status"><LoaderCircle className="icon-spin" size={23} /> Loading dashboard…</div>
      ) : (
        <>
          <section className="collector-summary-grid" aria-label="Collection summary">
            {cards.map(({ Icon, label, value, type }) => (
              <article className="collector-summary-card" key={label}>
                <span className="collector-summary-card__icon"><Icon size={17} /></span>
                <p>{label}</p>
                <strong className={type === 'number' ? 'is-number' : ''}>{value}</strong>
              </article>
            ))}
          </section>

          <InstallmentPanel
            title="Today's collection"
            eyebrow="DUE TODAY"
            installments={data?.todayInstallments || []}
            empty="No installments are scheduled for your assigned customers today."
            formatMoney={formatMoney}
          />
          <InstallmentPanel
            title="Overdue customers"
            eyebrow="FOLLOW UP"
            installments={data?.overdueInstallments || []}
            empty="There are no overdue installments for your assigned customers."
            formatMoney={formatMoney}
            overdue
          />
        </>
      )}
    </div>
  )
}

function InstallmentPanel({ title, eyebrow, installments, empty, formatMoney, overdue = false }) {
  return (
    <section className="collector-section">
      <header className="collector-section__heading">
        <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>
        <span>{installments.length} installment{installments.length === 1 ? '' : 's'}</span>
      </header>
      {installments.length === 0 ? (
        <div className="collector-page-state collector-page-state--empty">
          <CalendarDays size={20} /><span>{empty}</span>
        </div>
      ) : (
        <div className="collector-table-scroll">
          <table className="collector-data-table">
            <thead>
              <tr><th>Customer</th><th>Loan</th><th>Due</th><th>Scheduled</th><th>Paid</th><th>Outstanding</th><th>Status</th></tr>
            </thead>
            <tbody>
              {installments.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/collector/customers/${item.customer?.id}`}>
                      <strong>{item.customer?.fullName || 'Customer'}</strong>
                    </Link>
                    <span>{item.customer?.phone || '—'}</span>
                  </td>
                  <td>{item.loan?.id?.slice(-8).toUpperCase() || '—'} · #{item.installmentNumber}</td>
                  <td>{item.dueDate}</td>
                  <td>{formatMoney(item.scheduledAmountCents)}</td>
                  <td>{formatMoney(item.paidAmountCents)}</td>
                  <td>{formatMoney(item.outstandingAmountCents)}</td>
                  <td><span className={`collector-status${overdue ? ' is-overdue' : ''}`}>{item.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {overdue && installments.length > 0 && (
        <Link className="collector-section__link" to="/collector/customers">
          View assigned customers <ArrowUpRight size={14} />
        </Link>
      )}
    </section>
  )
}

export default CollectorDashboardPage
