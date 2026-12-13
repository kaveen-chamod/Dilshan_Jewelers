import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PasswordField from '../components/PasswordField.jsx'
import { api } from '../services/api.js'
import { getApiErrorMessage } from '../services/apiErrors.js'

function ResetPasswordPage() {
  const navigate = useNavigate()
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '',
  )
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      )
    }
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)

    try {
      const { data } = await api.post('/auth/reset-password', {
        token,
        password,
      })
      navigate('/login', {
        replace: true,
        state: { message: data.message },
      })
    } catch (requestError) {
      setError(
        getApiErrorMessage(
          requestError,
          'Unable to reset your password. Request a new reset link.',
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="reset-title">
        <Link className="auth-brand" to="/login" aria-label="Dilshan Jewelers">
          <img className="brand__logo" src="/d_logo.jpg" alt="" />
          <span className="brand__name">
            <strong>Dilshan</strong>
            <span>JEWELERS</span>
          </span>
        </Link>

        <div className="auth-card__heading">
          <p className="eyebrow">ACCOUNT RECOVERY</p>
          <h1 id="reset-title">Set a new password</h1>
          <p>Choose a password with at least 6 characters.</p>
        </div>

        {!token ? (
          <div className="form-alert" role="alert">
            This reset link is missing or invalid. Request a new link to
            continue.
          </div>
        ) : (
          <>
            {error && (
              <p className="form-alert" role="alert">
                {error}
              </p>
            )}
            <form className="auth-form" onSubmit={handleSubmit}>
              <PasswordField
                id="new-password"
                label="New password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={6}
              />
              <PasswordField
                id="confirm-password"
                label="Confirm new password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={6}
              />
              <button
                className="button button--primary auth-submit"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Updating password…' : 'Update password'}
              </button>
            </form>
          </>
        )}

        <Link className="auth-back-link" to="/forgot-password">
          <ArrowLeft size={15} /> Request another reset link
        </Link>
      </section>
    </main>
  )
}

export default ResetPasswordPage
