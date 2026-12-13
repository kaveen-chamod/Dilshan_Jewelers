import { ArrowLeft, ArrowRight, LoaderCircle, Search, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getApiErrorMessage } from '../services/apiErrors.js'
import { listAssignedCustomers } from '../services/collectorService.js'
import './CollectorPages.css'

const PAGE_SIZE = 12

function CollectorCustomersPage() {
  const [customers, setCustomers] = useState([])
  const [search, setSearch] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ totalPages: 0, totalCount: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchTerm(search.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    const loadCustomers = async () => {
      setLoading(true)
      setError('')
      try {
        const result = await listAssignedCustomers({
          page,
          limit: PAGE_SIZE,
          search: searchTerm,
        })
        if (active) {
          setCustomers(result.customers)
          setPagination(result.pagination)
        }
      } catch (requestError) {
        if (active) {
          setError(
            getApiErrorMessage(
              requestError,
              'Unable to load assigned customers.',
            ),
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadCustomers()
    return () => {
      active = false
    }
  }, [page, searchTerm])

  return (
    <div className="collector-workspace">
      <header className="collector-workspace__heading">
        <div><p className="eyebrow">YOUR CUSTOMER PORTFOLIO</p><h1>Assigned customers</h1><p>Search and open details for customers assigned to your account.</p></div>
        <Link className="collector-back-link" to="/collector/dashboard"><ArrowLeft size={15} /> Dashboard</Link>
      </header>

      <section className="collector-section">
        <label className="collector-customer-search">
          <Search size={16} aria-hidden="true" />
          <span className="collector-visually-hidden">Search assigned customers</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or phone" />
        </label>
        {error && <p className="collector-dashboard-error" role="alert">{error}</p>}
        {loading ? (
          <div className="collector-page-state" role="status"><LoaderCircle className="icon-spin" size={22} /> Loading customers…</div>
        ) : customers.length === 0 ? (
          <div className="collector-page-state collector-page-state--empty">
            <UserRound size={21} />
            <span>{searchTerm ? 'No assigned customer matches this search.' : 'No active customers are assigned to your account.'}</span>
          </div>
        ) : (
          <div className="collector-customer-grid">
            {customers.map((customer) => (
              <Link className="collector-customer-card" key={customer.id} to={`/collector/customers/${customer.id}`}>
                <span className="collector-customer-card__avatar"><UserRound size={18} /></span>
                <span className="collector-customer-card__copy"><strong>{customer.fullName}</strong><small>{customer.phone}</small></span>
                <ArrowRight size={16} />
              </Link>
            ))}
          </div>
        )}
        <div className="collector-customer-pagination">
          <span>{pagination.totalCount || 0} assigned customer{pagination.totalCount === 1 ? '' : 's'}</span>
          <div>
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>{page} / {Math.max(pagination.totalPages || 1, 1)}</span>
            <button type="button" disabled={page >= (pagination.totalPages || 1) || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </div>
      </section>
    </div>
  )
}

export default CollectorCustomersPage
