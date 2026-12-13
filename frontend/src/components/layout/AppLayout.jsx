import {
  Activity,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  CircleDollarSign,
  Gem,
  LayoutDashboard,
  LogOut,
  Settings,
  UsersRound,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { getDashboardPath, useAuth } from '../../auth/authState.js'
import { getApiErrorMessage } from '../../services/apiErrors.js'

function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [logoutError, setLogoutError] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const dashboardPath = getDashboardPath(user.role)
  const isAdmin = user.role === 'admin'
  const roleLabel = isAdmin ? 'Administrator' : 'Collector'
  const pageTitle =
    ({
      '/admin/collectors': 'Collector management',
      '/admin/customers': 'Customer management',
      '/admin/loans': 'Loan management',
      '/admin/reports': 'Reports',
      '/admin/settings': 'Settings',
      '/collector/customers': 'Assigned customers',
      '/collector/dashboard': 'Collection dashboard',
    }[pathname] ||
      (pathname.startsWith('/collector/customers/')
        ? 'Customer details'
        : isAdmin
          ? 'Dashboard overview'
          : 'Management workspace'))

  const adminNavigation = [
    { Icon: LayoutDashboard, label: 'Dashboard', to: dashboardPath },
    { Icon: UsersRound, label: 'Customers', to: '/admin/customers' },
    { Icon: CircleDollarSign, label: 'Loans', to: '/admin/loans' },
    { Icon: BriefcaseBusiness, label: 'Collectors', to: '/admin/collectors' },
    { Icon: ChartNoAxesCombined, label: 'Reports', to: '/admin/reports' },
    { Icon: Settings, label: 'Settings', to: '/admin/settings' },
  ]

  const handleLogout = async () => {
    setIsLoggingOut(true)
    setLogoutError('')

    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(getApiErrorMessage(error, 'Unable to sign out. Try again.'))
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink
          className="brand"
          to={dashboardPath}
          aria-label="Dilshan Jewelers home"
        >
          <img className="brand__logo" src="/d_logo.jpg" alt="" />
          <span className="brand__name">
            <strong>Dilshan</strong>
            <span>JEWELERS</span>
          </span>
        </NavLink>

        <div className="sidebar__section-label">
          {isAdmin ? 'MANAGEMENT' : 'WORKSPACE'}
        </div>
        <nav className="sidebar__nav" aria-label="Main navigation">
          {isAdmin ? (
            <>
              {adminNavigation.map(({ Icon, label, to }) =>
                to ? (
                  <NavLink
                    end
                    className={({ isActive }) =>
                      `nav-link${isActive ? ' nav-link--active' : ''}`
                    }
                    to={to}
                    key={label}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                  </NavLink>
                ) : (
                  <span
                    className="nav-link nav-link--unavailable"
                    aria-disabled="true"
                    title={`${label} is unavailable until its backend feature is implemented.`}
                    key={label}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                    <span className="nav-link__availability">Unavailable</span>
                  </span>
                ),
              )}
              <NavLink
                className={({ isActive }) =>
                  `nav-link nav-link--system${isActive ? ' nav-link--active' : ''}`
                }
                to="/system-status"
              >
                <Activity size={18} />
                <span>System status</span>
              </NavLink>
            </>
          ) : (
            <>
              <NavLink
                end
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link--active' : ''}`
                }
                to={dashboardPath}
              >
                <LayoutDashboard size={18} />
                <span>Overview</span>
              </NavLink>
              <NavLink
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link--active' : ''}`
                }
                to="/system-status"
              >
                <Activity size={18} />
                <span>System status</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="sidebar__footer">
          <span className="sidebar__footer-mark">
            <Gem size={16} />
          </span>
          <div>
            <strong>Dilshan Jewelers</strong>
            <span>Management workspace</span>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar__context">
            <span className="topbar__eyebrow">DILSHAN JEWELERS</span>
            <span className="topbar__divider" aria-hidden="true">
              /
            </span>
            <span>{pageTitle}</span>
          </div>
          <span className="topbar__badge">
            <span className="topbar__badge-dot" />
            {roleLabel}
          </span>
          <div className="topbar__user">
            <span className="topbar__user-name">{user.name}</span>
            <button
              className="topbar__logout"
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              <LogOut size={15} />
              <span>{isLoggingOut ? 'Signing out' : 'Sign out'}</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          {logoutError && (
            <p className="inline-alert" role="alert">
              {logoutError}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default AppLayout
