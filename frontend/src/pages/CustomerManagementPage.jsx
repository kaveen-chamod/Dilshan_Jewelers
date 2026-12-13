import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CircleAlert,
  Eye,
  LoaderCircle,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getApiErrorMessage } from '../services/apiErrors.js'
import {
  createCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from '../services/customerService.js'
import { listCollectors } from '../services/collectorService.js'
import {
  createInitialCustomerListState,
  getCustomerListStateAfterCreate,
} from './customerListState.js'
import './CustomerManagementPage.css'

const PAGE_SIZE = 10
const nicPattern = /^(?:\d{9}[VX]|\d{12})$/
const phonePattern = /^\+?[0-9]{7,15}$/
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const emptyForm = {
  fullName: '',
  nic: '',
  phone: '',
  email: '',
  emailVerified: false,
  address: '',
  dateOfBirth: '',
  isActive: 'true',
}

const normalizeNic = (value) =>
  value.trim().replace(/[\s-]/g, '').toUpperCase()

const normalizePhone = (value) => value.trim().replace(/[\s()-]/g, '')
const getColomboToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(
    new Date(),
  )

const getFormErrors = (form) => {
  const errors = {}
  const nic = normalizeNic(form.nic)
  const phone = normalizePhone(form.phone)

  if (form.fullName.trim().length < 2 || form.fullName.trim().length > 120) {
    errors.fullName = 'Enter a name between 2 and 120 characters.'
  }
  if (!nicPattern.test(nic)) {
    errors.nic = 'Enter a valid NIC.'
  }
  if (!phonePattern.test(phone)) {
    errors.phone = 'Enter a valid phone number.'
  }
  if (form.email.trim() && !emailPattern.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }
  if (form.email.trim().length > 254) {
    errors.email = 'Email must be no more than 254 characters.'
  }
  if (!form.address.trim() || form.address.trim().length > 500) {
    errors.address = 'Enter an address up to 500 characters.'
  }
  if (form.dateOfBirth && form.dateOfBirth > getColomboToday()) {
    errors.dateOfBirth = 'Date of birth cannot be in the future.'
  }

  return errors
}

const getServerFieldErrors = (error) =>
  (error.response?.data?.errors || []).reduce((errors, item) => {
    errors[item.field] = item.message
    return errors
  }, {})

function CustomerManagementPage() {
  const [searchParams] = useSearchParams()
  const [customers, setCustomers] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    totalCount: 0,
    totalPages: 0,
  })
  const [listState, setListState] = useState(createInitialCustomerListState)
  const { page, status, searchInput, search, refreshKey } = listState
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [success, setSuccess] = useState('')
  const [collectors, setCollectors] = useState([])
  const [collectorId, setCollectorId] = useState('')
  const [collectorLoadError, setCollectorLoadError] = useState('')
  const [panel, setPanel] = useState(() =>
    searchParams.get('new') === '1' ? { mode: 'create' } : null,
  )
  const [panelCustomer, setPanelCustomer] = useState(null)
  const [panelLoading, setPanelLoading] = useState(false)
  const [panelError, setPanelError] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formErrors, setFormErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    let active = true
    listCollectors({ page: 1, limit: 100, status: 'all' })
      .then((result) => {
        if (active) setCollectors(result.collectors)
      })
      .catch((error) => {
        if (active) {
          setCollectorLoadError(
            getApiErrorMessage(error, 'Unable to load collector filters.'),
          )
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true

    const load = async () => {
      setIsLoading(true)
      setLoadError('')

      try {
        const result = await listCustomers({
          page,
          limit: PAGE_SIZE,
          status,
          search,
          collectorId: collectorId || undefined,
        })

        if (active) {
          setCustomers(result.customers)
          setPagination(result.pagination)
        }
      } catch (error) {
        if (active) {
          setLoadError(
            getApiErrorMessage(error, 'Unable to load customers. Try again.'),
          )
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    load()

    return () => {
      active = false
    }
  }, [collectorId, page, refreshKey, search, status])

  useEffect(() => {
    if (!panel || panel.mode === 'create') {
      return undefined
    }

    let active = true

    getCustomer(panel.id)
      .then(({ customer }) => {
        if (!active) {
          return
        }

        setPanelCustomer(customer)
        if (panel.mode === 'edit') {
          setForm({
            fullName: customer.fullName || '',
            nic: customer.nic || '',
            phone: customer.phone || '',
            email: customer.email || '',
            emailVerified: Boolean(customer.email && customer.emailVerified),
            address: customer.address || '',
            dateOfBirth: customer.dateOfBirth
              ? new Date(customer.dateOfBirth).toISOString().slice(0, 10)
              : '',
            isActive: customer.isActive ? 'true' : 'false',
          })
        }
      })
      .catch((error) => {
        if (active) {
          setPanelError(
            getApiErrorMessage(error, 'Unable to load customer details.'),
          )
        }
      })
      .finally(() => {
        if (active) {
          setPanelLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [panel])

  const openCreatePanel = useCallback(() => {
    setPanel({ mode: 'create' })
    setPanelCustomer(null)
    setPanelLoading(false)
    setPanelError('')
    setForm(emptyForm)
    setFormErrors({})
    setFormError('')
  }, [])

  const closePanel = () => {
    if (isSaving) {
      return
    }
    setPanel(null)
    setPanelCustomer(null)
    setPanelLoading(false)
    setPanelError('')
    setFormError('')
    setFormErrors({})
  }

  const openCustomerPanel = (mode, customer) => {
    setPanel({ mode, id: customer.id })
    setPanelCustomer(null)
    setPanelLoading(true)
    setPanelError('')
    setFormError('')
    setFormErrors({})
  }

  const handleSearch = (event) => {
    event.preventDefault()
    setListState((current) => ({
      ...current,
      page: 1,
      search: searchInput.trim(),
    }))
    setSuccess('')
  }

  const clearSearch = () => {
    setListState((current) => ({
      ...current,
      searchInput: '',
      search: '',
      page: 1,
    }))
    setSuccess('')
  }

  const handleFormChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'email' && value !== current.email
        ? { emailVerified: false }
        : {}),
    }))
    setFormErrors((current) => {
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const validationErrors = getFormErrors(form)
    setFormErrors(validationErrors)
    setFormError('')

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    const customerData = {
      fullName: form.fullName.trim(),
      nic: normalizeNic(form.nic),
      phone: form.phone.trim(),
      email: form.email.trim(),
      emailVerified: Boolean(form.email.trim() && form.emailVerified),
      address: form.address.trim(),
      dateOfBirth: form.dateOfBirth,
    }

    if (panel.mode === 'create') {
      if (!customerData.email) {
        delete customerData.email
      }
      if (!customerData.dateOfBirth) {
        delete customerData.dateOfBirth
      }
    } else {
      customerData.isActive = form.isActive === 'true'
    }

    setIsSaving(true)

    try {
      if (panel.mode === 'create') {
        await createCustomer(customerData)
        setSuccess('Customer added successfully.')
        setListState(getCustomerListStateAfterCreate)
      } else {
        await updateCustomer(panel.id, customerData)
        setSuccess('Customer details updated successfully.')
        setListState((current) => ({
          ...current,
          refreshKey: current.refreshKey + 1,
        }))
      }
      setPanel(null)
      setPanelCustomer(null)
    } catch (error) {
      setFormErrors(getServerFieldErrors(error))
      setFormError(
        getApiErrorMessage(error, 'Unable to save customer details. Try again.'),
      )
    } finally {
      setIsSaving(false)
    }
  }

  const retryPanelLoad = () => {
    setPanelLoading(true)
    setPanelError('')
    setPanel((current) => (current ? { ...current } : current))
  }

  const totalPages = Math.max(pagination.totalPages, 1)
  const firstResult =
    pagination.totalCount === 0 ? 0 : (pagination.page - 1) * PAGE_SIZE + 1
  const lastResult = Math.min(pagination.page * PAGE_SIZE, pagination.totalCount)

  return (
    <div className="customer-page">
      <header className="customer-page__heading">
        <div>
          <p className="eyebrow">CUSTOMER DIRECTORY</p>
          <h1>Customer management</h1>
          <p>Maintain customer profiles and keep contact details up to date.</p>
        </div>
        <button className="button button--primary customer-add-button" type="button" onClick={openCreatePanel}>
          <Plus size={16} />
          Add customer
        </button>
      </header>

      {success && (
        <p className="customer-alert customer-alert--success" role="status">
          <BadgeCheck size={16} />
          {success}
        </p>
      )}

      <section className="customer-list-panel" aria-label="Customer records">
        <div className="customer-list-panel__top">
          <div>
            <h2>Customers</h2>
            <p>
              {pagination.totalCount} record
              {pagination.totalCount === 1 ? '' : 's'}
            </p>
          </div>
          <button
            className="customer-refresh-button"
            type="button"
            onClick={() =>
              setListState((current) => ({
                ...current,
                refreshKey: current.refreshKey + 1,
              }))
            }
            disabled={isLoading}
            aria-label="Refresh customers"
            title="Refresh customers"
          >
            <RefreshCw size={15} className={isLoading ? 'customer-spin' : ''} />
          </button>
        </div>

        <div className="customer-toolbar">
          <form className="customer-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search customers by name, NIC, or phone"
              type="search"
              value={searchInput}
              onChange={(event) =>
                setListState((current) => ({
                  ...current,
                  searchInput: event.target.value,
                }))
              }
              placeholder="Search name, NIC, or phone"
              maxLength={100}
            />
            {searchInput && (
              <button
                type="button"
                className="customer-search__clear"
                onClick={clearSearch}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
            <button className="customer-search__submit" type="submit">
              Search
            </button>
          </form>

          <label className="customer-status-filter">
            <span>Status</span>
            <select
              value={status}
              onChange={(event) => {
                setListState((current) => ({
                  ...current,
                  status: event.target.value,
                  page: 1,
                }))
                setSuccess('')
              }}
            >
              <option value="all">All customers</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>

          <label className="customer-status-filter">
            <span>Collector</span>
            <select
              value={collectorId}
              onChange={(event) => {
                setCollectorId(event.target.value)
                setListState((current) => ({ ...current, page: 1 }))
                setSuccess('')
              }}
            >
              <option value="">All collectors</option>
              {collectors.map((collector) => (
                <option key={collector.id} value={collector.id}>
                  {collector.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>

        {collectorLoadError && (
          <p className="customer-alert" role="alert">{collectorLoadError}</p>
        )}
        {loadError ? (
          <div className="customer-state customer-state--error" role="alert">
            <CircleAlert size={20} />
            <strong>Couldn’t load customers</strong>
            <span>{loadError}</span>
            <button
              className="button button--primary"
              type="button"
              onClick={() =>
                setListState((current) => ({
                  ...current,
                  refreshKey: current.refreshKey + 1,
                }))
              }
            >
              Try again
            </button>
          </div>
        ) : isLoading ? (
          <div className="customer-state" role="status">
            <LoaderCircle size={23} className="customer-spin" />
            <span>Loading customers…</span>
          </div>
        ) : customers.length === 0 ? (
          <div className="customer-state">
            <span className="customer-state__icon">
              <UserRound size={20} />
            </span>
            <strong>{search || status !== 'all' || collectorId ? 'No matching customers' : 'No customers yet'}</strong>
            <span>
              {search || status !== 'all' || collectorId
                ? 'Try another search or filter.'
                : 'Add a customer to start building your directory.'}
            </span>
            {!search && status === 'all' && !collectorId && (
              <button
                className="button button--primary"
                type="button"
                onClick={openCreatePanel}
              >
                <Plus size={15} />
                Add customer
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="customer-table-wrap">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th scope="col">Customer name</th>
                    <th scope="col">NIC</th>
                    <th scope="col">Phone</th>
                    <th scope="col">Email</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <button
                          className="customer-name-button"
                          type="button"
                          onClick={() => openCustomerPanel('details', customer)}
                        >
                          <span className="customer-avatar">
                            {customer.fullName.slice(0, 1).toUpperCase()}
                          </span>
                          <span>{customer.fullName}</span>
                        </button>
                      </td>
                      <td className="customer-table__mono">{customer.nic}</td>
                      <td>{customer.phone}</td>
                      <td>{customer.email || '—'}</td>
                      <td>
                        <span
                          className={`customer-status customer-status--${customer.isActive ? 'active' : 'inactive'}`}
                        >
                          <span />
                          {customer.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <div className="customer-row-actions">
                          <button
                            type="button"
                            onClick={() => openCustomerPanel('details', customer)}
                            aria-label={`View ${customer.fullName}`}
                            title="View details"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openCustomerPanel('edit', customer)}
                            aria-label={`Edit ${customer.fullName}`}
                            title="Edit customer"
                          >
                            <Pencil size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="customer-pagination">
              <span>
                Showing {firstResult}–{lastResult} of {pagination.totalCount}
              </span>
              <div>
                <button
                  type="button"
                  onClick={() =>
                    setListState((current) => ({
                      ...current,
                      page: Math.max(1, current.page - 1),
                    }))
                  }
                  disabled={page <= 1 || isLoading}
                  aria-label="Previous page"
                >
                  <ArrowLeft size={15} />
                  Previous
                </button>
                <span>
                  Page {pagination.page} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setListState((current) => ({
                      ...current,
                      page: Math.min(totalPages, current.page + 1),
                    }))
                  }
                  disabled={page >= totalPages || isLoading}
                  aria-label="Next page"
                >
                  Next
                  <ArrowRight size={15} />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {panel && (
        <div
          className="customer-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closePanel()
            }
          }}
        >
          <section
            className="customer-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-dialog-title"
          >
            <header className="customer-dialog__header">
              <div>
                <p className="eyebrow">
                  {panel.mode === 'create'
                    ? 'NEW PROFILE'
                    : panel.mode === 'edit'
                      ? 'EDIT PROFILE'
                      : 'CUSTOMER PROFILE'}
                </p>
                <h2 id="customer-dialog-title">
                  {panel.mode === 'create'
                    ? 'Add customer'
                    : panel.mode === 'edit'
                      ? 'Edit customer'
                      : 'Customer details'}
                </h2>
              </div>
              <button
                className="customer-dialog__close"
                type="button"
                onClick={closePanel}
                disabled={isSaving}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </header>

            {panelLoading ? (
              <div className="customer-state customer-state--compact" role="status">
                <LoaderCircle size={22} className="customer-spin" />
                <span>Loading customer details…</span>
              </div>
            ) : panelError ? (
              <div className="customer-state customer-state--compact customer-state--error" role="alert">
                <CircleAlert size={20} />
                <strong>Unable to load this profile</strong>
                <span>{panelError}</span>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={retryPanelLoad}
                >
                  Try again
                </button>
              </div>
            ) : panel.mode === 'details' && panelCustomer ? (
              <div className="customer-details">
                <div className="customer-details__identity">
                  <span className="customer-details__avatar">
                    {panelCustomer.fullName.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <h3>{panelCustomer.fullName}</h3>
                    <span
                      className={`customer-status customer-status--${panelCustomer.isActive ? 'active' : 'inactive'}`}
                    >
                      <span />
                      {panelCustomer.isActive ? 'Active customer' : 'Inactive customer'}
                    </span>
                  </div>
                </div>
                <dl className="customer-details__grid">
                  <div>
                    <dt>NIC</dt>
                    <dd>{panelCustomer.nic}</dd>
                  </div>
                  <div>
                    <dt>Phone</dt>
                    <dd><Phone size={14} />{panelCustomer.phone}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd><Mail size={14} />{panelCustomer.email || 'Not provided'}{panelCustomer.email && <small>{panelCustomer.emailVerified ? ' · verified' : ' · not verified'}</small>}</dd>
                  </div>
                  <div>
                    <dt>Date of birth</dt>
                    <dd>
                      <CalendarDays size={14} />
                      {panelCustomer.dateOfBirth
                        ? new Date(panelCustomer.dateOfBirth).toLocaleDateString()
                        : 'Not provided'}
                    </dd>
                  </div>
                  <div className="customer-details__address">
                    <dt>Address</dt>
                    <dd><MapPin size={14} />{panelCustomer.address}</dd>
                  </div>
                  <div>
                    <dt>Added</dt>
                    <dd>
                      {panelCustomer.createdAt
                        ? new Date(panelCustomer.createdAt).toLocaleDateString()
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <footer className="customer-dialog__footer">
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={closePanel}
                  >
                    Close
                  </button>
                  <button
                    className="button button--primary"
                    type="button"
                    onClick={() => openCustomerPanel('edit', panelCustomer)}
                  >
                    <Pencil size={15} />
                    Edit customer
                  </button>
                </footer>
              </div>
            ) : (
              <form className="customer-form" onSubmit={handleSubmit} noValidate>
                {formError && (
                  <p className="customer-alert customer-alert--error" role="alert">
                    <CircleAlert size={15} />
                    {formError}
                  </p>
                )}
                <div className="customer-form__grid">
                  <label className="customer-field">
                    <span>Full name <b>*</b></span>
                    <input
                      name="fullName"
                      value={form.fullName}
                      onChange={handleFormChange}
                      maxLength={120}
                      autoComplete="name"
                      aria-invalid={Boolean(formErrors.fullName)}
                      aria-describedby={formErrors.fullName ? 'customer-name-error' : undefined}
                    />
                    {formErrors.fullName && <small id="customer-name-error">{formErrors.fullName}</small>}
                  </label>

                  <label className="customer-field">
                    <span>NIC <b>*</b></span>
                    <input
                      name="nic"
                      value={form.nic}
                      onChange={handleFormChange}
                      maxLength={30}
                      autoComplete="off"
                      aria-invalid={Boolean(formErrors.nic)}
                      aria-describedby={formErrors.nic ? 'customer-nic-error' : undefined}
                    />
                    {formErrors.nic && <small id="customer-nic-error">{formErrors.nic}</small>}
                  </label>

                  <label className="customer-field">
                    <span>Phone <b>*</b></span>
                    <input
                      name="phone"
                      type="tel"
                      value={form.phone}
                      onChange={handleFormChange}
                      maxLength={40}
                      autoComplete="tel"
                      aria-invalid={Boolean(formErrors.phone)}
                      aria-describedby={formErrors.phone ? 'customer-phone-error' : undefined}
                    />
                    {formErrors.phone && <small id="customer-phone-error">{formErrors.phone}</small>}
                  </label>

                  <label className="customer-field">
                    <span>Email <i>Optional</i></span>
                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleFormChange}
                      maxLength={254}
                      autoComplete="email"
                      aria-invalid={Boolean(formErrors.email)}
                      aria-describedby={formErrors.email ? 'customer-email-error' : undefined}
                    />
                    {formErrors.email && <small id="customer-email-error">{formErrors.email}</small>}
                  </label>
                  {form.email.trim() && (
                    <label className="customer-field customer-field--verification">
                      <span>
                        <input
                          type="checkbox"
                          checked={form.emailVerified}
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              emailVerified: event.target.checked,
                            }))
                          }
                        />
                        Email address verified with customer
                      </span>
                      <small>Only mark verified after confirming this address directly with the customer.</small>
                    </label>
                  )}

                  <label className="customer-field">
                    <span>Date of birth <i>Optional</i></span>
                    <input
                      name="dateOfBirth"
                      type="date"
                      value={form.dateOfBirth}
                      max={getColomboToday()}
                      onChange={handleFormChange}
                      aria-invalid={Boolean(formErrors.dateOfBirth)}
                      aria-describedby={formErrors.dateOfBirth ? 'customer-dob-error' : undefined}
                    />
                    {formErrors.dateOfBirth && <small id="customer-dob-error">{formErrors.dateOfBirth}</small>}
                  </label>

                  {panel.mode === 'edit' && (
                    <label className="customer-field">
                      <span>Status</span>
                      <select
                        name="isActive"
                        value={form.isActive}
                        onChange={handleFormChange}
                      >
                        <option value="true">Active</option>
                        <option value="false">Inactive</option>
                      </select>
                    </label>
                  )}

                  <label className="customer-field customer-field--wide">
                    <span>Address <b>*</b></span>
                    <textarea
                      name="address"
                      value={form.address}
                      onChange={handleFormChange}
                      maxLength={500}
                      rows={3}
                      aria-invalid={Boolean(formErrors.address)}
                      aria-describedby={formErrors.address ? 'customer-address-error' : undefined}
                    />
                    {formErrors.address && <small id="customer-address-error">{formErrors.address}</small>}
                  </label>
                </div>
                <footer className="customer-dialog__footer">
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={closePanel}
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                  <button
                    className="button button--primary"
                    type="submit"
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <LoaderCircle size={15} className="customer-spin" />
                    ) : (
                      <Plus size={15} />
                    )}
                    {isSaving
                      ? 'Saving…'
                      : panel.mode === 'create'
                        ? 'Add customer'
                        : 'Save changes'}
                  </button>
                </footer>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default CustomerManagementPage
