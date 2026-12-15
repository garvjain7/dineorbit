import { Navigate, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { useDineOrbitStore } from './core/store'
import { selectStaffById, roleCan } from './core/selectors'
import { GuestMenu } from './features/guest/GuestMenu'
import { LoginPage } from './features/login/LoginPage'
import { AdminDemo, AdminHome, AdminSettings, AdminStaff } from './features/admin/AdminPages'
import './styles/app.css'

const OwnerPanel = lazy(() => import('./features/owner/OwnerPanel').then(module => ({ default: module.OwnerPanel })))
const StaffWorkspace = lazy(() => import('./features/workspace/StaffWorkspace').then(module => ({ default: module.StaffWorkspace })))

function LazyWorkspace({ view }: { view: 'waiter' | 'kitchen' | 'manager' | 'tables' | 'stations' | 'settings' | 'staff' }) {
  return <Suspense fallback={<main className="staff-page" aria-live="polite">Loading workspace…</main>}><StaffWorkspace view={view} /></Suspense>
}

function roleHome(role: string): string {
  if (role === 'Admin') return '/admin'
  if (role === 'Waiter') return '/staff'
  if (role === 'Cook') return '/kitchen'
  return '/manager'
}

export function App() {
  const location = useLocation()
  const pathname = location.pathname
  const domain = useDineOrbitStore(state => state.domain)
  const sessionAccountId = useDineOrbitStore(state => state.sessionAccountId)
  const signOut = useDineOrbitStore(state => state.signOut)
  const account = selectStaffById(domain, sessionAccountId)
  useEffect(() => { if (sessionAccountId && !account?.active) signOut() }, [account?.active, sessionAccountId, signOut])

  if (pathname === '/login') return account?.active ? <Navigate to={roleHome(account.role)} replace /> : <LoginPage />
  if (pathname === '/') return <Navigate to="/login" replace />
  if (pathname.startsWith('/t/')) return <Navigate to={`/menu${location.search.replace(/([?&])table=[^&]*/g, '$1').replace(/[?&]$/, '')}`} replace />
  if (pathname === '/menu') return <GuestMenu />

  if (pathname === '/admin') {
    if (!account?.active) return <Navigate to="/login" replace />
    if (account.role !== 'Admin') return <Navigate to={roleHome(account.role)} replace />
    return <AdminHome />
  }

  if (pathname.startsWith('/admin/')) {
    if (!account?.active) return <Navigate to="/login" replace />
    if (account.role !== 'Admin') return <Navigate to={roleHome(account.role)} replace />
    if (pathname === '/admin/settings') return <AdminSettings />
    if (pathname === '/admin/demo') return <AdminDemo />
    if (pathname === '/admin/staff') return <AdminStaff />
    return <Navigate to="/admin" replace />
  }

  if (pathname.startsWith('/staff') || pathname.startsWith('/kitchen') || pathname.startsWith('/manager')) {
    if (!account?.active) {
      return <Navigate to="/login" replace />
    }
    if (!roleCan(account.role, pathname)) {
      const requestedView = pathname === '/kitchen' ? 'kitchen' : pathname === '/manager/menu' ? 'manager' : pathname === '/manager/tables' ? 'tables' : pathname === '/manager/stations' ? 'stations' : pathname === '/manager/settings' ? 'settings' : pathname === '/manager/staff' ? 'staff' : pathname.endsWith('/floor') ? 'waiter' : 'manager'
      return <LazyWorkspace view={requestedView} />
    }
    if (account.role === 'Admin' && pathname === '/manager/settings') return <Navigate to="/admin/settings" replace />
    if (account.role === 'Admin' && pathname === '/manager/staff') return <Navigate to="/admin/staff" replace />
    if (pathname === '/staff') return <LazyWorkspace view="waiter" />
    if (pathname === '/staff/floor') return <LazyWorkspace view={account.role === 'Manager' ? 'manager' : 'waiter'} />
    if (pathname === '/kitchen') return <LazyWorkspace view="kitchen" />
    if (pathname === '/manager/menu') return <Suspense fallback={<main className="staff-page" aria-live="polite">Loading menu controls…</main>}><OwnerPanel /></Suspense>
    if (pathname === '/manager/tables') return <LazyWorkspace view="tables" />
    if (pathname === '/manager/stations') return <LazyWorkspace view="stations" />
    if (pathname === '/manager/settings') return <LazyWorkspace view="settings" />
    if (pathname === '/manager/staff') return <LazyWorkspace view="staff" />
    return <LazyWorkspace view="manager" />
  }

  return <Navigate to="/login" replace />
}
