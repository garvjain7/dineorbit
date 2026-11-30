import { Navigate, useLocation } from 'react-router-dom'
import { GuestMenu } from './features/guest/GuestMenu'
import { OwnerPanel } from './features/owner/OwnerPanel'
import { useDineOrbitStore } from './core/store'
import { selectDefaultTable } from './core/selectors'
import './styles/app.css'

export function App() {
  const location = useLocation()
  const role = new URLSearchParams(location.search).get('role')
  const domain = useDineOrbitStore(state => state.domain)
  const firstTable = selectDefaultTable(domain)
  if (location.pathname === '/owner' || role === 'owner') return <OwnerPanel />
  if (location.pathname === '/' && firstTable) return <Navigate to={`/t/${encodeURIComponent(firstTable.id)}${location.search}`} replace />
  return <GuestMenu />
}
