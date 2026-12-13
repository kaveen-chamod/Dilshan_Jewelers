import {
  CalendarDays,
  Check,
  CircleAlert,
  Clock3,
  BadgeCheck,
  Pencil,
  Plus,
  Trash2,
  LoaderCircle,
  RefreshCw,
  Save,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { getApiErrorMessage } from '../services/apiErrors.js'
import {
  getHolidayGroups,
  hasDuplicateHolidayDate,
  isValidDateOnly,
  WEEKDAYS,
} from '../services/shopCalendar.js'
import {
  formatRateBps,
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
  parseInterestRateBps,
} from '../services/loanCalculations.js'
import {
  addShopHoliday,
  deleteShopHoliday,
  getShopSettings,
  getLoanSettings,
  updateShopHoliday,
  updateShopWorkingDays,
  updateLoanSettings,
  updateBusinessDetails,
} from '../services/settingsService.js'
import './SettingsPage.css'

function SettingsPage() {
  const [settings, setSettings] = useState(null)
  const [rateInput, setRateInput] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [shopSettings, setShopSettings] = useState(null)
  const [workingDaysDraft, setWorkingDaysDraft] = useState([])
  const [timezoneDraft, setTimezoneDraft] = useState('')
  const [isShopLoading, setIsShopLoading] = useState(true)
  const [shopLoadError, setShopLoadError] = useState('')
  const [shopReloadKey, setShopReloadKey] = useState(0)
  const [isSavingWorkingDays, setIsSavingWorkingDays] = useState(false)
  const [workingDaysError, setWorkingDaysError] = useState('')
  const [workingDaysSuccess, setWorkingDaysSuccess] = useState('')
  const [holidayFormOpen, setHolidayFormOpen] = useState(false)
  const [editingHolidayId, setEditingHolidayId] = useState(null)
  const [holidayForm, setHolidayForm] = useState({
    date: '',
    name: '',
    description: '',
  })
  const [holidayFormError, setHolidayFormError] = useState('')
  const [holidayFormSuccess, setHolidayFormSuccess] = useState('')
  const [isSavingHoliday, setIsSavingHoliday] = useState(false)
  const [deletingHolidayId, setDeletingHolidayId] = useState('')
  const [holidayActionError, setHolidayActionError] = useState('')
  const [businessDraft, setBusinessDraft] = useState({
    businessName: 'Dilshan Jewelers',
    businessAddress: '',
    businessPhone: '',
    businessEmail: '',
  })
  const [businessError, setBusinessError] = useState('')
  const [businessSuccess, setBusinessSuccess] = useState('')
  const [isSavingBusiness, setIsSavingBusiness] = useState(false)

  useEffect(() => {
    let active = true
    const loadShopSettings = async () => {
      setIsShopLoading(true)
      setShopLoadError('')
      try {
        const { settings: loadedSettings } = await getShopSettings()
        if (!active) return
        setShopSettings(loadedSettings)
        setWorkingDaysDraft(loadedSettings.workingDays)
        setTimezoneDraft(loadedSettings.timezone)
        setBusinessDraft({
          businessName: loadedSettings.businessName || 'Dilshan Jewelers',
          businessAddress: loadedSettings.businessAddress || '',
          businessPhone: loadedSettings.businessPhone || '',
          businessEmail: loadedSettings.businessEmail || '',
        })
      } catch (error) {
        if (active) {
          setShopLoadError(
            getApiErrorMessage(error, 'Unable to load shop calendar settings.'),
          )
        }
      } finally {
        if (active) setIsShopLoading(false)
      }
    }

    loadShopSettings()

    return () => {
      active = false
    }
  }, [shopReloadKey])

  const handleWorkingDaysSave = async (event) => {
    event.preventDefault()
    setWorkingDaysError('')
    setWorkingDaysSuccess('')

    const timezone = timezoneDraft.trim()
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    } catch {
      setWorkingDaysError('Enter a valid IANA timezone, such as Asia/Colombo.')
      return
    }

    setIsSavingWorkingDays(true)
    try {
      const { settings: updatedSettings } = await updateShopWorkingDays({
        workingDays: workingDaysDraft,
        timezone,
      })
      setShopSettings(updatedSettings)
      setWorkingDaysDraft(updatedSettings.workingDays)
      setTimezoneDraft(updatedSettings.timezone)
      setWorkingDaysSuccess('Shop working days and timezone saved.')
    } catch (error) {
      const fieldError = error.response?.data?.errors?.[0]?.message
      setWorkingDaysError(
        fieldError ||
          getApiErrorMessage(error, 'Unable to save shop calendar settings.'),
      )
    } finally {
      setIsSavingWorkingDays(false)
    }
  }

  const handleBusinessSave = async (event) => {
    event.preventDefault()
    setBusinessError('')
    setBusinessSuccess('')
    setIsSavingBusiness(true)
    try {
      const { settings: updatedSettings } =
        await updateBusinessDetails(businessDraft)
      setShopSettings(updatedSettings)
      setBusinessDraft({
        businessName: updatedSettings.businessName,
        businessAddress: updatedSettings.businessAddress,
        businessPhone: updatedSettings.businessPhone,
        businessEmail: updatedSettings.businessEmail,
      })
      setBusinessSuccess('Business information saved.')
    } catch (error) {
      const fieldError = error.response?.data?.errors?.[0]?.message
      setBusinessError(
        fieldError ||
          getApiErrorMessage(error, 'Unable to save business information.'),
      )
    } finally {
      setIsSavingBusiness(false)
    }
  }

  const toggleWorkingDay = (weekday) => {
    setWorkingDaysDraft((current) => {
      const selected = new Set(current)
      if (selected.has(weekday)) selected.delete(weekday)
      else selected.add(weekday)
      return WEEKDAYS.map(({ value }) => value).filter((value) =>
        selected.has(value),
      )
    })
    setWorkingDaysError('')
    setWorkingDaysSuccess('')
  }

  const openHolidayForm = (holiday = null) => {
    setEditingHolidayId(holiday?.id || null)
    setHolidayForm({
      date: holiday?.date || '',
      name: holiday?.name || '',
      description: holiday?.description || '',
    })
    setHolidayFormError('')
    setHolidayFormSuccess('')
    setHolidayActionError('')
    setHolidayFormOpen(true)
  }

  const closeHolidayForm = () => {
    if (isSavingHoliday) return
    setHolidayFormOpen(false)
    setEditingHolidayId(null)
    setHolidayForm({ date: '', name: '', description: '' })
    setHolidayFormError('')
  }

  const handleHolidaySave = async (event) => {
    event.preventDefault()
    setHolidayFormError('')
    setHolidayFormSuccess('')

    const date = holidayForm.date.trim()
    const name = holidayForm.name.trim()
    const description = holidayForm.description.trim()
    if (!isValidDateOnly(date)) {
      setHolidayFormError('Select a valid holiday date.')
      return
    }
    if (!name || name.length > 120) {
      setHolidayFormError('Holiday name must be between 1 and 120 characters.')
      return
    }
    if (description.length > 500) {
      setHolidayFormError('Description must be no more than 500 characters.')
      return
    }
    if (
      hasDuplicateHolidayDate(
        shopSettings.holidays,
        date,
        editingHolidayId,
      )
    ) {
      setHolidayFormError('A holiday already exists for this date.')
      return
    }

    setIsSavingHoliday(true)
    try {
      const holiday = { date, name, description }
      const { settings: updatedSettings } = editingHolidayId
        ? await updateShopHoliday(editingHolidayId, holiday)
        : await addShopHoliday(holiday)
      setShopSettings(updatedSettings)
      setHolidayFormOpen(false)
      setEditingHolidayId(null)
      setHolidayForm({ date: '', name: '', description: '' })
      setHolidayFormSuccess(
        editingHolidayId ? 'Holiday updated successfully.' : 'Holiday added successfully.',
      )
    } catch (error) {
      const fieldError = error.response?.data?.errors?.[0]?.message
      setHolidayFormError(
        fieldError ||
          getApiErrorMessage(error, 'Unable to save this holiday. Try again.'),
      )
    } finally {
      setIsSavingHoliday(false)
    }
  }

  const handleHolidayDelete = async (holiday) => {
    if (
      !window.confirm(
        `Delete "${holiday.name}" on ${holiday.date}? This cannot be undone.`,
      )
    ) {
      return
    }

    setDeletingHolidayId(holiday.id)
    setHolidayActionError('')
    setHolidayFormSuccess('')
    try {
      const { settings: updatedSettings } = await deleteShopHoliday(holiday.id)
      setShopSettings(updatedSettings)
      if (editingHolidayId === holiday.id) {
        setHolidayFormOpen(false)
        setEditingHolidayId(null)
        setHolidayForm({ date: '', name: '', description: '' })
      }
      setHolidayFormSuccess('Holiday deleted successfully.')
    } catch (error) {
      setHolidayActionError(
        getApiErrorMessage(error, 'Unable to delete this holiday. Try again.'),
      )
    } finally {
      setDeletingHolidayId('')
    }
  }

  const holidayGroups = shopSettings
    ? getHolidayGroups(shopSettings.holidays, shopSettings.timezone)
    : { upcoming: [], previous: [] }

  const renderHolidays = (holidays) =>
    holidays.map((holiday) => (
      <article className="shop-holiday" key={holiday.id}>
        <div className="shop-holiday__date">
          <CalendarDays size={16} />
          <time dateTime={holiday.date}>{holiday.date}</time>
        </div>
        <div className="shop-holiday__details">
          <strong>{holiday.name}</strong>
          {holiday.description && <span>{holiday.description}</span>}
        </div>
        <div className="shop-holiday__actions">
          <button
            type="button"
            onClick={() => openHolidayForm(holiday)}
            aria-label={`Edit ${holiday.name}`}
            title="Edit holiday"
            disabled={Boolean(deletingHolidayId)}
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            className="shop-holiday__delete"
            onClick={() => handleHolidayDelete(holiday)}
            aria-label={`Delete ${holiday.name}`}
            title="Delete holiday"
            disabled={Boolean(deletingHolidayId)}
          >
            {deletingHolidayId === holiday.id ? (
              <LoaderCircle size={15} className="settings-spin" />
            ) : (
              <Trash2 size={15} />
            )}
          </button>
        </div>
      </article>
    ))

  useEffect(() => {
    let active = true
    const loadSettings = async () => {
      setIsLoading(true)
      setLoadError('')
      try {
        const { settings: loadedSettings } = await getLoanSettings()
        if (!active) return
        setSettings(loadedSettings)
        setRateInput(formatRateBps(loadedSettings.defaultInterestRateBps))
      } catch (error) {
        if (active) {
          setLoadError(
            getApiErrorMessage(error, 'Unable to load loan settings. Try again.'),
          )
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    loadSettings()

    return () => {
      active = false
    }
  }, [reloadKey])

  const handleSave = async (event) => {
    event.preventDefault()
    const defaultInterestRateBps = parseInterestRateBps(rateInput.trim())
    setFormError('')
    setSuccess('')

    if (defaultInterestRateBps === null) {
      setFormError(
        `Enter a monthly rate from ${formatRateBps(MIN_INTEREST_RATE_BPS)}% to ${formatRateBps(MAX_INTEREST_RATE_BPS)}%, with up to 2 decimal places.`,
      )
      return
    }

    if (
      !window.confirm(
        `Update the global default monthly interest rate to ${formatRateBps(defaultInterestRateBps)}%? Existing loans will not change.`,
      )
    ) {
      return
    }

    setIsSaving(true)
    try {
      const result = await updateLoanSettings({ defaultInterestRateBps })
      setSettings(result.settings)
      setRateInput(formatRateBps(result.settings.defaultInterestRateBps))
      setSuccess('Global loan interest rate updated successfully.')
    } catch (error) {
      const fieldError = error.response?.data?.errors?.find(
        (item) => item.field === 'defaultInterestRateBps',
      )
      setFormError(
        fieldError?.message ||
          getApiErrorMessage(error, 'Unable to save loan settings. Try again.'),
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="settings-page">
      <header className="settings-page__heading">
        <div>
          <p className="eyebrow">ADMIN PREFERENCES</p>
          <h1>Settings</h1>
          <p>Configure lending defaults and the shop collection calendar.</p>
        </div>
      </header>

      <section className="settings-panel" aria-labelledby="business-settings-title">
        <header className="settings-panel__header">
          <div>
            <p className="eyebrow">BUSINESS INFORMATION</p>
            <h2 id="business-settings-title">PDF and receipt identity</h2>
            <p>These details appear on generated agreements, receipts, and reports.</p>
          </div>
        </header>
        <form className="settings-form" onSubmit={handleBusinessSave}>
          {businessError && <p className="settings-alert settings-alert--error" role="alert">{businessError}</p>}
          {businessSuccess && <p className="settings-alert settings-alert--success" role="status">{businessSuccess}</p>}
          <label className="settings-field" htmlFor="business-name">
            <span>Business name <b>*</b></span>
            <div className="settings-field__input"><input id="business-name" required maxLength={120} disabled={isSavingBusiness || isShopLoading || Boolean(shopLoadError)} value={businessDraft.businessName} onChange={(event) => setBusinessDraft((current) => ({ ...current, businessName: event.target.value }))} /></div>
          </label>
          <label className="settings-field" htmlFor="business-address">
            <span>Business address</span>
            <div className="settings-field__input"><input id="business-address" maxLength={500} disabled={isSavingBusiness || isShopLoading || Boolean(shopLoadError)} value={businessDraft.businessAddress} onChange={(event) => setBusinessDraft((current) => ({ ...current, businessAddress: event.target.value }))} /></div>
          </label>
          <label className="settings-field" htmlFor="business-phone">
            <span>Business phone</span>
            <div className="settings-field__input"><input id="business-phone" maxLength={40} disabled={isSavingBusiness || isShopLoading || Boolean(shopLoadError)} value={businessDraft.businessPhone} onChange={(event) => setBusinessDraft((current) => ({ ...current, businessPhone: event.target.value }))} /></div>
          </label>
          <label className="settings-field" htmlFor="business-email">
            <span>Business email</span>
            <div className="settings-field__input"><input id="business-email" type="email" maxLength={254} disabled={isSavingBusiness || isShopLoading || Boolean(shopLoadError)} value={businessDraft.businessEmail} onChange={(event) => setBusinessDraft((current) => ({ ...current, businessEmail: event.target.value }))} /></div>
          </label>
          <footer className="settings-form__footer">
            <button className="button button--primary" type="submit" disabled={isSavingBusiness || isShopLoading || Boolean(shopLoadError)}>
              {isSavingBusiness ? <LoaderCircle size={15} className="settings-spin" /> : <Save size={15} />}
              {isSavingBusiness ? 'Saving…' : 'Save business details'}
            </button>
          </footer>
        </form>
      </section>

      <section className="settings-panel" aria-labelledby="loan-settings-title">
        <header className="settings-panel__header">
          <div>
            <p className="eyebrow">LOAN SETTINGS</p>
            <h2 id="loan-settings-title">Global default interest rate</h2>
            <p>Monthly flat rate applied to new loans unless an Admin selects a custom rate.</p>
          </div>
          {settings && (
            <span className="settings-current-rate">
              {formatRateBps(settings.defaultInterestRateBps)}%
              <small>per month</small>
            </span>
          )}
        </header>

        {success && (
          <p className="settings-alert settings-alert--success" role="status">
            <BadgeCheck size={16} />
            {success}
          </p>
        )}

        {loadError ? (
          <div className="settings-state settings-state--error" role="alert">
            <CircleAlert size={20} />
            <strong>Couldn’t load loan settings</strong>
            <span>{loadError}</span>
            <button
              className="button button--primary"
              type="button"
              onClick={() => {
                setIsLoading(true)
                setLoadError('')
                setReloadKey((current) => current + 1)
              }}
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        ) : isLoading ? (
          <div className="settings-state" role="status">
            <LoaderCircle size={23} className="settings-spin" />
            <span>Loading loan settings…</span>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSave} noValidate>
            {formError && (
              <p className="settings-alert settings-alert--error" role="alert">
                <CircleAlert size={16} />
                {formError}
              </p>
            )}
            <label className="settings-field" htmlFor="default-interest-rate">
              <span>Default monthly flat interest rate <b>*</b></span>
              <div className="settings-field__input">
                <input
                  id="default-interest-rate"
                  type="text"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(event) => {
                    setRateInput(event.target.value)
                    setFormError('')
                  }}
                  maxLength={6}
                  aria-invalid={Boolean(formError)}
                  aria-describedby="interest-rate-range"
                  disabled={isSaving}
                />
                <span>% / month</span>
              </div>
              <small id="interest-rate-range">
                Allowed range: {formatRateBps(MIN_INTEREST_RATE_BPS)}%–{formatRateBps(MAX_INTEREST_RATE_BPS)}%, up to two decimal places.
              </small>
            </label>

            <div className="settings-note">
              <strong>Existing loans are not recalculated.</strong>
              <span>
                This default applies to future loan applications only. Every loan keeps its original rate and calculated amounts as an immutable snapshot.
              </span>
            </div>

            <footer className="settings-form__footer">
              <button className="button button--primary" type="submit" disabled={isSaving}>
                {isSaving ? (
                  <LoaderCircle size={15} className="settings-spin" />
                ) : (
                  <Save size={15} />
                )}
                {isSaving ? 'Saving…' : 'Save rate'}
              </button>
            </footer>
          </form>
        )}
      </section>

      <section className="settings-panel shop-calendar-panel" aria-labelledby="shop-calendar-title">
        <header className="settings-panel__header">
          <div>
            <p className="eyebrow">SHOP CALENDAR</p>
            <h2 id="shop-calendar-title">Working days</h2>
            <p>Choose the weekdays when the shop accepts collections. Holidays always override a working weekday.</p>
          </div>
        </header>

        {shopLoadError ? (
          <div className="settings-state settings-state--error" role="alert">
            <CircleAlert size={20} />
            <strong>Couldn’t load shop settings</strong>
            <span>{shopLoadError}</span>
            <button
              className="button button--primary"
              type="button"
              onClick={() => {
                setIsShopLoading(true)
                setShopLoadError('')
                setShopReloadKey((current) => current + 1)
              }}
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        ) : isShopLoading ? (
          <div className="settings-state" role="status">
            <LoaderCircle size={23} className="settings-spin" />
            <span>Loading shop calendar settings…</span>
          </div>
        ) : shopSettings && (
          <>
            {workingDaysSuccess && (
              <p className="settings-alert settings-alert--success" role="status">
                <BadgeCheck size={16} />
                {workingDaysSuccess}
              </p>
            )}
            {workingDaysError && (
              <p className="settings-alert settings-alert--error" role="alert">
                <CircleAlert size={16} />
                {workingDaysError}
              </p>
            )}
            <form className="shop-calendar-form" onSubmit={handleWorkingDaysSave}>
              <fieldset className="shop-weekdays">
                <legend>Collection weekdays</legend>
                <div className="shop-weekdays__grid">
                  {WEEKDAYS.map(({ value, label }) => (
                    <label className="shop-weekday" key={value}>
                      <input
                        type="checkbox"
                        checked={workingDaysDraft.includes(value)}
                        onChange={() => toggleWorkingDay(value)}
                        disabled={isSavingWorkingDays}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {workingDaysDraft.length === 0 && (
                <p className="shop-calendar-warning" role="status">
                  <CircleAlert size={16} />
                  No working days are selected. Calendar calculations will not treat any date as a collection day until you configure at least one.
                </p>
              )}

              <label className="settings-field shop-timezone-field" htmlFor="shop-timezone">
                <span>Shop timezone <b>*</b></span>
                <div className="settings-field__input">
                  <input
                    id="shop-timezone"
                    type="text"
                    value={timezoneDraft}
                    onChange={(event) => {
                      setTimezoneDraft(event.target.value)
                      setWorkingDaysError('')
                    }}
                    maxLength={100}
                    aria-invalid={Boolean(workingDaysError)}
                    disabled={isSavingWorkingDays}
                  />
                  <Clock3 size={15} />
                </div>
                <small>Use an IANA timezone such as Asia/Colombo or UTC.</small>
              </label>

              <footer className="settings-form__footer">
                <button className="button button--primary" type="submit" disabled={isSavingWorkingDays}>
                  {isSavingWorkingDays ? (
                    <LoaderCircle size={15} className="settings-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  {isSavingWorkingDays ? 'Saving…' : 'Save working days'}
                </button>
              </footer>
            </form>

            <section className="shop-holidays" aria-labelledby="shop-holidays-title">
              <header className="shop-holidays__header">
                <div>
                  <p className="eyebrow">HOLIDAY CALENDAR</p>
                  <h3 id="shop-holidays-title">Holidays</h3>
                  <p>Configured dates are never collection days, even when the weekday is selected above.</p>
                </div>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={() => openHolidayForm()}
                  disabled={Boolean(deletingHolidayId)}
                >
                  <Plus size={15} />
                  Add holiday
                </button>
              </header>

              {holidayFormSuccess && (
                <p className="settings-alert settings-alert--success" role="status">
                  <BadgeCheck size={16} />
                  {holidayFormSuccess}
                </p>
              )}
              {holidayActionError && (
                <p className="settings-alert settings-alert--error" role="alert">
                  <CircleAlert size={16} />
                  {holidayActionError}
                </p>
              )}

              {holidayFormOpen && (
                <form className="shop-holiday-form" onSubmit={handleHolidaySave} noValidate>
                  <div className="shop-holiday-form__heading">
                    <h4>{editingHolidayId ? 'Edit holiday' : 'Add holiday'}</h4>
                    <button
                      type="button"
                      onClick={closeHolidayForm}
                      aria-label="Close holiday form"
                      disabled={isSavingHoliday}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {holidayFormError && (
                    <p className="settings-alert settings-alert--error" role="alert">
                      <CircleAlert size={16} />
                      {holidayFormError}
                    </p>
                  )}
                  <div className="shop-holiday-form__grid">
                    <label className="settings-field" htmlFor="holiday-date">
                      <span>Holiday date <b>*</b></span>
                      <input
                        id="holiday-date"
                        type="date"
                        value={holidayForm.date}
                        onChange={(event) => {
                          setHolidayForm((current) => ({ ...current, date: event.target.value }))
                          setHolidayFormError('')
                        }}
                        required
                      />
                    </label>
                    <label className="settings-field" htmlFor="holiday-name">
                      <span>Holiday name <b>*</b></span>
                      <input
                        id="holiday-name"
                        type="text"
                        value={holidayForm.name}
                        onChange={(event) => {
                          setHolidayForm((current) => ({ ...current, name: event.target.value }))
                          setHolidayFormError('')
                        }}
                        maxLength={120}
                        required
                      />
                    </label>
                    <label className="settings-field shop-holiday-form__description" htmlFor="holiday-description">
                      <span>Description <i>Optional</i></span>
                      <textarea
                        id="holiday-description"
                        value={holidayForm.description}
                        onChange={(event) => setHolidayForm((current) => ({ ...current, description: event.target.value }))}
                        maxLength={500}
                        rows={3}
                      />
                    </label>
                  </div>
                  <footer className="shop-holiday-form__footer">
                    <button className="button button--secondary" type="button" onClick={closeHolidayForm} disabled={isSavingHoliday}>
                      Cancel
                    </button>
                    <button className="button button--primary" type="submit" disabled={isSavingHoliday}>
                      {isSavingHoliday ? (
                        <LoaderCircle size={15} className="settings-spin" />
                      ) : (
                        <Check size={15} />
                      )}
                      {isSavingHoliday ? 'Saving…' : editingHolidayId ? 'Save changes' : 'Add holiday'}
                    </button>
                  </footer>
                </form>
              )}

              {shopSettings.holidays.length === 0 ? (
                <div className="shop-holidays__empty">
                  <CalendarDays size={20} />
                  <strong>No holidays configured</strong>
                  <span>Add a holiday to exclude it from future collection-day calculations.</span>
                </div>
              ) : (
                <div className="shop-holidays__groups">
                  <section aria-label="Upcoming holidays">
                    <h4>Upcoming</h4>
                    {holidayGroups.upcoming.length > 0 ? (
                      renderHolidays(holidayGroups.upcoming)
                    ) : (
                      <p className="shop-holidays__empty-group">No upcoming holidays.</p>
                    )}
                  </section>
                  <section aria-label="Previous holidays">
                    <h4>Previous</h4>
                    {holidayGroups.previous.length > 0 ? (
                      renderHolidays(holidayGroups.previous)
                    ) : (
                      <p className="shop-holidays__empty-group">No previous holidays.</p>
                    )}
                  </section>
                </div>
              )}
            </section>
          </>
        )}
      </section>
    </div>
  )
}

export default SettingsPage
