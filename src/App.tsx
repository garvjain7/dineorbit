import { Link, Navigate, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { useDineOrbitStore } from './core/store'
import { selectStaffById, roleCan } from './core/selectors'
import { OwnerPanel } from './features/owner/OwnerPanel'
import { GuestMenu } from './features/guest/GuestMenu'
import { LoginPage } from './features/login/LoginPage'
import { StaffWorkspace } from './features/workspace/StaffWorkspace'
import './styles/app.css'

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
    return <main className="staff-page"><header className="page-header staff-topbar"><div><p className="eyebrow">DineOrbit</p><h1>Admin</h1><p>Admin controls will be added in a later phase.</p></div><Link className="back-link" to="/menu">← Back to guest menu</Link></header></main>
  }

  if (pathname.startsWith('/staff') || pathname.startsWith('/kitchen') || pathname.startsWith('/manager')) {
    if (!account?.active) {
      return <Navigate to="/login" replace />
    }
    if (!roleCan(account.role, pathname)) {
      const requestedView = pathname === '/kitchen' ? 'kitchen' : pathname === '/manager/menu' ? 'manager' : pathname === '/manager/tables' ? 'tables' : pathname === '/manager/stations' ? 'stations' : pathname === '/manager/settings' ? 'settings' : pathname === '/manager/staff' ? 'staff' : pathname.endsWith('/floor') ? 'waiter' : 'manager'
      return <StaffWorkspace view={requestedView} />
    }
    if (pathname === '/staff') return <StaffWorkspace view="waiter" />
    if (pathname === '/staff/floor') return <StaffWorkspace view={account.role === 'Manager' ? 'manager' : 'waiter'} />
    if (pathname === '/kitchen') return <StaffWorkspace view="kitchen" />
    if (pathname === '/manager/menu') return <OwnerPanel />
    if (pathname === '/manager/tables') return <StaffWorkspace view="tables" />
    if (pathname === '/manager/stations') return <StaffWorkspace view="stations" />
    if (pathname === '/manager/settings') return <StaffWorkspace view="settings" />
    if (pathname === '/manager/staff') return <StaffWorkspace view="staff" />
    return <StaffWorkspace view="manager" />
  }

  return <Navigate to="/login" replace />
}
