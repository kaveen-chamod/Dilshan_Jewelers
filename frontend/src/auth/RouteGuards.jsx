import { LoaderCircle } from 'lucide-react'
import { Navigate, Outlet } from 'react-router-dom'
import { getDashboardPath, useAuth } from './authState.js'

function AuthLoading() {
  return (
    <main className="auth-state">
      <LoaderCircle className="icon-spin" size={25} aria-hidden="true" />
      <p>Checking your session…</p>
    </main>
  )
}

function AuthUnavailable() {
  const { authError, retrySessionCheck, isLoading } = useAuth()

  return (
    <main className="auth-state">
      <h1>Session unavailable</h1>
      <p role="alert">{authError}</p>
      <button
        className="button button--primary"
        type="button"
        onClick={retrySessionCheck}
        disabled={isLoading}
      >
        {isLoading ? 'Checking…' : 'Try again'}
      </button>
    </main>
  )
}

export function PublicOnlyRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return <AuthLoading />
  }

  if (user) {
    return <Navigate to={getDashboardPath(user.role)} replace />
  }

  return <Outlet />
}

export function RequireAuth() {
  const { user, isLoading, authError } = useAuth()

  if (isLoading) {
    return <AuthLoading />
  }

  if (authError) {
    return <AuthUnavailable />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

export function RequireRole({ role, children }) {
  const { user } = useAuth()

  if (user.role !== role) {
    return <Navigate to={getDashboardPath(user.role)} replace />
  }

  return children
}

export function RoleDashboardRedirect() {
  const { user } = useAuth()
  return <Navigate to={getDashboardPath(user.role)} replace />
}
