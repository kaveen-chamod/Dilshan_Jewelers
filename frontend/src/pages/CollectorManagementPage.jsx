import {
  Check,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getApiErrorMessage } from '../services/apiErrors.js'
import {
  createCollector,
  getCollector,
  listCollectors,
  updateCollector,
  updateCollectorCustomers,
  updateCollectorStatus,
} from '../services/collectorService.js'
import { listCustomers } from '../services/customerService.js'
import './CollectorManagementPage.css'

const EMPTY_FORM = {
  fullName: '',
  email: '',
  phone: '',
  employeeReference: '',
  password: '',
}
const PAGE_SIZE = 10

function CollectorManagementPage() {
  const [collectors, setCollectors] = useState([])
  const [pagination, setPagination] = useState({ page: 1, totalPages: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [status, setStatus] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [panel, setPanel] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [initialAssignedIds, setInitialAssignedIds] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerSearchTerm, setCustomerSearchTerm] = useState('')
  const [customerPage, setCustomerPage] = useState(1)
  const [customerOptions, setCustomerOptions] = useState([])
  const [customerPagination, setCustomerPagination] = useState({
    totalPages: 0,
  })
  const [customersLoading, setCustomersLoading] = useState(false)
  const [panelError, setPanelError] = useState('')

  const loadCollectors = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await listCollectors({
        page,
        limit: PAGE_SIZE,
        search: searchTerm,
        status,
      })
      setCollectors(result.collectors)
      setPagination(result.pagination)
    } catch (requestError) {
      setError(
        getApiErrorMessage(requestError, 'Unable to load collectors. Try again.'),
      )
    } finally {
      setLoading(false)
    }
  }, [page, searchTerm, status])

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const timer = window.setTimeout(() => loadCollectors(), 0)
    return () => window.clearTimeout(timer)
  }, [loadCollectors])

  useEffect(() => {
    if (!panel || panel.mode !== 'assign') return undefined
    let active = true
    const loadActiveCustomers = async () => {
      setCustomersLoading(true)
      setPanelError('')
      try {
        const result = await listCustomers({
          status: 'all',
          page: customerPage,
          limit: PAGE_SIZE,
          search: customerSearchTerm,
        })
        if (active) {
          setCustomerOptions(result.customers)
          setCustomerPagination(result.pagination)
        }
      } catch (requestError) {
        if (active) {
          setPanelError(
            getApiErrorMessage(
              requestError,
              'Unable to load active customers.',
            ),
          )
        }
      } finally {
        if (active) setCustomersLoading(false)
      }
    }
    loadActiveCustomers()
    return () => {
      active = false
    }
  }, [customerPage, customerSearchTerm, panel])

  useEffect(() => {
    if (!panel || panel.mode !== 'assign') return undefined
    const timer = window.setTimeout(() => {
      setCustomerPage(1)
      setCustomerSearchTerm(customerSearch.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [customerSearch, panel])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const openCreate = () => {
    setPanel({ mode: 'create' })
    setForm(EMPTY_FORM)
    setPanelError('')
  }

  const openEdit = (collector) => {
    setPanel({ mode: 'edit', collector })
    setForm({
      fullName: collector.fullName,
      email: collector.email,
      phone: collector.phone,
      employeeReference: collector.employeeReference,
      password: '',
    })
    setPanelError('')
  }

  const openAssignments = async (collector) => {
    setPanel({ mode: 'assign', collector })
    setPanelError('')
    setCustomerSearch('')
    setCustomerSearchTerm('')
    setCustomerPage(1)
    setCustomersLoading(true)
    try {
      let result = await getCollector(collector.id, {
        page: 1,
        limit: 100,
      })
      const currentIds = result.customers.map((customer) => customer.id)
      for (let currentPage = 2; currentPage <= result.pagination.totalPages; currentPage += 1) {
        result = await getCollector(collector.id, {
          page: currentPage,
          limit: 100,
        })
        currentIds.push(...result.customers.map((customer) => customer.id))
      }
      setInitialAssignedIds(currentIds)
      setSelectedIds(currentIds)
    } catch (requestError) {
      setPanelError(
        getApiErrorMessage(requestError, 'Unable to load assignments.'),
      )
    } finally {
      setCustomersLoading(false)
    }
  }

  const closePanel = () => {
    if (saving) return
    setPanel(null)
    setPanelError('')
  }

  const saveCollector = async (event) => {
    event.preventDefault()
    setSaving(true)
    setPanelError('')
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        employeeReference: form.employeeReference.trim(),
      }
      if (panel.mode === 'create') {
        await createCollector({ ...payload, password: form.password })
        setSuccess('Collector account created.')
      } else {
        await updateCollector(panel.collector.id, payload)
        setSuccess('Collector details updated.')
      }
      setPanel(null)
      await loadCollectors()
    } catch (requestError) {
      setPanelError(
        getApiErrorMessage(requestError, 'Unable to save collector details.'),
      )
    } finally {
      setSaving(false)
    }
  }

  const saveAssignments = async () => {
    setSaving(true)
    setPanelError('')
    try {
      const selected = new Set(selectedIds)
      await updateCollectorCustomers(panel.collector.id, {
        customerIds: selectedIds.filter(
          (customerId) => !initialAssignedIds.includes(customerId),
        ),
        removeCustomerIds: initialAssignedIds.filter(
          (customerId) => !selected.has(customerId),
        ),
      })
      setSuccess('Customer assignments saved.')
      setPanel(null)
      await loadCollectors()
    } catch (requestError) {
      setPanelError(
        getApiErrorMessage(requestError, 'Unable to save assignments.'),
      )
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (collector) => {
    setError('')
    setSuccess('')
    try {
      await updateCollectorStatus(collector.id, !collector.isActive)
      setSuccess(
        collector.isActive
          ? 'Collector deactivated. Their current assignments were preserved.'
          : 'Collector activated.',
      )
      await loadCollectors()
    } catch (requestError) {
      setError(
        getApiErrorMessage(requestError, 'Unable to update collector status.'),
      )
    }
  }

  const toggleCustomer = (customerId) => {
    setSelectedIds((ids) =>
      ids.includes(customerId)
        ? ids.filter((id) => id !== customerId)
        : [...ids, customerId],
    )
  }

  return (
    <div className="collector-page">
      <header className="collector-page__heading">
        <div>
          <p className="eyebrow">TEAM MANAGEMENT</p>
          <h1>Collectors</h1>
          <p>Create collector accounts and manage their customer assignments.</p>
        </div>
        <button
          className="button button--primary"
          type="button"
          onClick={openCreate}
        >
          <Plus size={16} /> Add collector
        </button>
      </header>

      {success && <p className="collector-alert collector-alert--success" role="status">{success}</p>}
      {error && <p className="collector-alert" role="alert">{error}</p>}

      <section className="collector-panel">
        <div className="collector-toolbar">
          <label className="collector-search">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">Search collectors</span>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Search name, email or reference"
            />
          </label>
          <label className="collector-status-filter">
            <span className="visually-hidden">Filter by status</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
            >
              <option value="all">All accounts</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>

        {loading ? (
          <div className="collector-state" role="status">
            <LoaderCircle className="icon-spin" size={22} /> Loading collectors…
          </div>
        ) : collectors.length === 0 ? (
          <div className="collector-state">
            <UsersRound size={22} />
            <strong>No collectors found</strong>
            <span>Create an account to begin assigning customers.</span>
          </div>
        ) : (
          <div className="collector-table-wrap">
            <table className="collector-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Employee reference</th>
                  <th>Contact</th>
                  <th>Customers</th>
                  <th>Status</th>
                  <th><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {collectors.map((collector) => (
                  <tr key={collector.id}>
                    <td>
                      <strong>{collector.fullName}</strong>
                      <span>{collector.email}</span>
                    </td>
                    <td>{collector.employeeReference || '—'}</td>
                    <td>{collector.phone || '—'}</td>
                    <td>{collector.assignedCustomerCount}</td>
                    <td>
                      <span className={`collector-badge${collector.isActive ? ' is-active' : ''}`}>
                        {collector.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="collector-actions">
                        <button type="button" onClick={() => openEdit(collector)} aria-label={`Edit ${collector.fullName}`}>
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => openAssignments(collector)} aria-label={`Manage ${collector.fullName} customers`}>
                          <UsersRound size={15} />
                        </button>
                        <button type="button" onClick={() => toggleStatus(collector)}>
                          {collector.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="collector-pagination">
          <span>
            {pagination.totalCount || 0} collector
            {pagination.totalCount === 1 ? '' : 's'}
          </span>
          <div>
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>{page} / {Math.max(pagination.totalPages || 1, 1)}</span>
            <button type="button" disabled={page >= (pagination.totalPages || 1) || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </div>
      </section>

      {panel && (
        <div className="collector-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closePanel()}>
          <section className="collector-modal" role="dialog" aria-modal="true" aria-labelledby="collector-modal-title">
            <header>
              <div>
                <span className="collector-modal__icon"><UserRound size={17} /></span>
                <h2 id="collector-modal-title">
                  {panel.mode === 'create'
                    ? 'Create collector'
                    : panel.mode === 'edit'
                      ? 'Edit collector'
                      : `Assignments · ${panel.collector.fullName}`}
                </h2>
              </div>
              <button type="button" onClick={closePanel} aria-label="Close dialog"><X size={18} /></button>
            </header>
            {panelError && <p className="collector-alert" role="alert">{panelError}</p>}
            {panel.mode === 'assign' ? (
              <div className="collector-assignment">
                <p>Choose active customers to assign. Unchecking a currently assigned customer removes that assignment. Customers assigned elsewhere will be reassigned.</p>
                <label className="collector-search">
                  <Search size={16} aria-hidden="true" />
                  <span className="visually-hidden">Search active customers</span>
                  <input value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Search active customers" />
                </label>
                {customersLoading ? (
                  <div className="collector-state" role="status"><LoaderCircle className="icon-spin" size={20} /> Loading customers…</div>
                ) : customerOptions.length === 0 ? (
                  <div className="collector-state">No active customers match this search.</div>
                ) : (
                  <div className="collector-assignment__list">
                    {customerOptions.map((customer) => (
                      <label key={customer.id}>
                        <input
                          type="checkbox"
                          checked={selectedSet.has(customer.id)}
                          disabled={!customer.isActive && !selectedSet.has(customer.id)}
                          onChange={() => toggleCustomer(customer.id)}
                        />
                        <span><strong>{customer.fullName}</strong><small>{customer.phone}</small></span>
                        {customer.assignedCollectorId &&
                          customer.assignedCollectorId !== panel.collector.id && (
                            <small>Reassign</small>
                          )}
                        {!customer.isActive && <small>Inactive · assignment removal only</small>}
                        {selectedSet.has(customer.id) && <Check size={16} aria-label="Selected" />}
                      </label>
                    ))}
                  </div>
                )}
                <div className="collector-pagination collector-pagination--modal">
                  <span>{selectedIds.length} selected</span>
                  <div>
                    <button type="button" disabled={customerPage <= 1 || customersLoading} onClick={() => setCustomerPage((value) => value - 1)}>Previous</button>
                    <span>{customerPage} / {Math.max(customerPagination.totalPages || 1, 1)}</span>
                    <button type="button" disabled={customerPage >= (customerPagination.totalPages || 1) || customersLoading} onClick={() => setCustomerPage((value) => value + 1)}>Next</button>
                  </div>
                </div>
                <footer>
                  <button className="button button--secondary" type="button" onClick={closePanel} disabled={saving}>Cancel</button>
                  <button className="button button--primary" type="button" onClick={saveAssignments} disabled={saving || customersLoading}>
                    {saving ? 'Saving…' : 'Save assignments'}
                  </button>
                </footer>
              </div>
            ) : (
              <form className="collector-form" onSubmit={saveCollector}>
                <label>Full name<input required minLength={2} maxLength={80} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label>
                <label>Email<input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                <label>Phone<input required type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                <label>Employee/reference ID<input required maxLength={40} value={form.employeeReference} onChange={(event) => setForm({ ...form, employeeReference: event.target.value })} /></label>
                {panel.mode === 'create' && (
                  <label>Temporary password<input required type="password" minLength={6} maxLength={72} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><small>Use the account password reset flow to change it later.</small></label>
                )}
                <footer>
                  <button className="button button--secondary" type="button" onClick={closePanel} disabled={saving}>Cancel</button>
                  <button className="button button--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save collector'}</button>
                </footer>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default CollectorManagementPage
