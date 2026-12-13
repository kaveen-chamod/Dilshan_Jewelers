import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api.js'
import { getApiErrorMessage } from '../services/apiErrors.js'

function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setError('')
    setIsSubmitting(true)

    try {
      const { data } = await api.post('/auth/forgot-password', {
        email: email.trim(),
      })
      setMessage(data.message)
    } catch (requestError) {
      setError(
        getApiErrorMessage(
          requestError,
          'Unable to submit your request. Try again later.',
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="forgot-title">
        <Link className="auth-brand" to="/login" aria-label="Dilshan Jewelers">
          <img className="brand__logo" src="/d_logo.jpg" alt="" />
          <span className="brand__name">
            <strong>Dilshan</strong>
            <span>JEWELERS</span>
          </span>
        </Link>

        <div className="auth-card__heading">
          <p className="eyebrow">ACCOUNT RECOVERY</p>
          <h1 id="forgot-title">Forgot your password?</h1>
          <p>
            Enter your account email. If it is associated with an active
            account, we will send a secure reset link.
          </p>
        </div>

        {message && (
          <p className="form-alert form-alert--success" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
          <button
            className="button button--primary auth-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Sending request…' : 'Send reset link'}
          </button>
        </form>

        <Link className="auth-back-link" to="/login">
          <ArrowLeft size={15} /> Back to sign in
        </Link>
      </section>
    </main>
  )
}

export default ForgotPasswordPage
