import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './App.css'
import { AuthProvider } from './auth/AuthContext.jsx'
import {
  PublicOnlyRoute,
  RequireAuth,
  RequireRole,
  RoleDashboardRedirect,
} from './auth/RouteGuards.jsx'
import AppLayout from './components/layout/AppLayout.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import SystemStatusPage from './pages/SystemStatusPage.jsx'

const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.jsx'))
const CustomerManagementPage = lazy(
  () => import('./pages/CustomerManagementPage.jsx'),
)
const LoanManagementPage = lazy(() => import('./pages/LoanManagementPage.jsx'))
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'))
const CollectorManagementPage = lazy(
  () => import('./pages/CollectorManagementPage.jsx'),
)
const CollectorDashboardPage = lazy(
  () => import('./pages/CollectorDashboardPage.jsx'),
)
const CollectorCustomersPage = lazy(
  () => import('./pages/CollectorCustomersPage.jsx'),
)
const CollectorCustomerPage = lazy(
  () => import('./pages/CollectorCustomerPage.jsx'),
)
const ReportsPage = lazy(() => import('./pages/ReportsPage.jsx'))

const PageLoading = ({ label }) => (
  <main className="auth-state" role="status">
    <p>Loading {label}…</p>
  </main>
)

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>

          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route index element={<RoleDashboardRedirect />} />
              <Route
                path="/admin/dashboard"
                element={
                  <RequireRole role="admin">
                    <Suspense
                      fallback={
                        <main className="auth-state" role="status">
                          <p>Loading dashboard…</p>
                        </main>
                      }
                    >
                      <AdminDashboardPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/admin/customers"
                element={
                  <RequireRole role="admin">
                    <Suspense
                      fallback={
                        <main className="auth-state" role="status">
                          <p>Loading customers…</p>
                        </main>
                      }
                    >
                      <CustomerManagementPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/admin/loans"
                element={
                  <RequireRole role="admin">
                    <Suspense
                      fallback={
                        <main className="auth-state" role="status">
                          <p>Loading loans…</p>
                        </main>
                      }
                    >
                      <LoanManagementPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <RequireRole role="admin">
                    <Suspense
                      fallback={
                        <main className="auth-state" role="status">
                          <p>Loading settings…</p>
                        </main>
                      }
                    >
                      <SettingsPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <RequireRole role="admin">
                    <Suspense fallback={<PageLoading label="reports" />}>
                      <ReportsPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/admin/collectors"
                element={
                  <RequireRole role="admin">
                    <Suspense fallback={<PageLoading label="collectors" />}>
                      <CollectorManagementPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/collector/dashboard"
                element={
                  <RequireRole role="collector">
                    <Suspense fallback={<PageLoading label="dashboard" />}>
                      <CollectorDashboardPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/collector/customers"
                element={
                  <RequireRole role="collector">
                    <Suspense fallback={<PageLoading label="customers" />}>
                      <CollectorCustomersPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/collector/customers/:customerId"
                element={
                  <RequireRole role="collector">
                    <Suspense fallback={<PageLoading label="customer details" />}>
                      <CollectorCustomerPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route path="/system-status" element={<SystemStatusPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
