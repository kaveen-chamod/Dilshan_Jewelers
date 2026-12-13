import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getDashboardPath, useAuth } from '../auth/authState.js'
import PasswordField from '../components/PasswordField.jsx'
import { getApiErrorMessage } from '../services/apiErrors.js'

function LoginPage() {
  const { login } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const user = await login(email.trim(), password)
      navigate(getDashboardPath(user.role), { replace: true })
    } catch (requestError) {
      setError(
        getApiErrorMessage(
          requestError,
          'Unable to sign in. Check your connection and try again.',
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <Link className="auth-brand" to="/login" aria-label="Dilshan Jewelers">
          <img className="brand__logo" src="/d_logo.jpg" alt="" />
          <span className="brand__name">
            <strong>Dilshan</strong>
            <span>JEWELERS</span>
          </span>
        </Link>

        <div className="auth-card__heading">
          <p className="eyebrow">SECURE WORKSPACE ACCESS</p>
          <h1 id="login-title">Welcome back</h1>
          <p>Sign in with your Dilshan Jewelers account.</p>
        </div>

        {location.state?.message && (
          <p className="form-alert form-alert--success" role="status">
            {location.state.message}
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
              autoComplete="username"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <PasswordField
            id="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          <div className="auth-form__options">
            <span>Secure, session-based sign in</span>
            <Link to="/forgot-password">Forgot password?</Link>
          </div>

          <button
            className="button button--primary auth-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="auth-card__footnote">
          Access is managed by your Dilshan Jewelers administrator.
        </p>
      </section>
    </main>
  )
}

export default LoginPage
