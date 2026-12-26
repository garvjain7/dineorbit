import { useMemo, useState, type FormEvent } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { validateSettings } from '../../core/validation'
import type { RestaurantSettings, Role, StaffAccount } from '../../core/events'
import { isLastActiveAdmin, validateStaffSave } from '../../core/access'
import { selectStaffById } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'

const roles: Role[] = ['Admin', 'Manager', 'Waiter', 'Cook']

function AdminFrame({ title, children }: { title: string; children: React.ReactNode }) {
  const navigate = useNavigate()
  const signOut = useDineOrbitStore(state => state.signOut)
  return <main className="staff-page admin-page"><header className="page-header staff-topbar"><div><p className="eyebrow">DineOrbit · Admin</p><h1>{title}</h1><p>Restaurant controls for this demo.</p></div><div className="workspace-actions"><Link className="back-link" to="/admin">Admin home</Link><button className="quiet-button" type="button" onClick={() => { signOut(); navigate('/login', { replace: true }) }}>Sign out</button></div></header><nav className="admin-nav" aria-label="Admin pages"><NavLink to="/admin" end>Overview</NavLink><NavLink to="/admin/settings">Restaurant settings</NavLink><NavLink to="/admin/demo">Demo controls</NavLink><NavLink to="/admin/staff">Staff accounts</NavLink></nav>{children}</main>
}

function currencyDecimals(code: string): number {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2 }
  catch { return 2 }
}

export function AdminHome() {
  const identity = useDineOrbitStore(state => state.domain.settings.restaurantName)
  return <AdminFrame title="Admin">
    <div className="admin-home-layout">
      <section className="admin-section admin-overview" aria-labelledby="admin-overview-title">
        <p className="eyebrow">Restaurant administration</p><h2 id="admin-overview-title">{identity}</h2>
        <p>Set up the guest experience, control the demo pace, and manage who can sign in.</p>
        <div className="admin-link-list" aria-label="Administration pages">
          <Link to="/admin/settings"><strong>Restaurant settings</strong><span>Identity, currency, charges, payment and guest Wi-Fi</span><span className="admin-link-arrow" aria-hidden="true">Open</span></Link>
          <Link to="/admin/demo"><strong>Demo controls</strong><span>Speed, ambient activity, autopilot and restart</span><span className="admin-link-arrow" aria-hidden="true">Open</span></Link>
          <Link to="/admin/staff"><strong>Staff accounts</strong><span>Manage roles, demo credentials and active access</span><span className="admin-link-arrow" aria-hidden="true">Open</span></Link>
        </div>
      </section>
      <aside className="admin-home-rail">
        <section className="admin-section admin-manager-shortcut" aria-labelledby="manager-workspace-title">
          <div><p className="eyebrow">Daily service</p><h2 id="manager-workspace-title">Manager workspace</h2><p>Review the floor, edit the menu, manage tables, and configure kitchen stations.</p></div>
          <Link className="manager-open-link" to="/manager">Open floor view <span aria-hidden="true">→</span></Link>
        </section>
        <section className="admin-home-note"><span className="admin-note-mark" aria-hidden="true">DO</span><div><strong>Powered by DineOrbit</strong><p>Restaurant settings and staff accounts are demo data stored in this browser.</p></div></section>
      </aside>
    </div>
  </AdminFrame>
}

function csv(values: string[]): string { return values.join(', ') }
function parseCsv(value: string): string[] { return value.split(',').map(item => item.trim()).filter(Boolean) }

export function AdminSettings() {
  const domain = useDineOrbitStore(state => state.domain)
  const accountId = useDineOrbitStore(state => state.sessionAccountId)
  const saveSettings = useDineOrbitStore(state => state.saveSettings)
  const renameRestaurant = useDineOrbitStore(state => state.renameRestaurant)
  const [draft, setDraft] = useState<RestaurantSettings>(() => structuredClone(domain.settings))
  const [errors, setErrors] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const update = (patch: Partial<RestaurantSettings>) => setDraft(current => ({ ...current, ...patch }))
  function submit(event: FormEvent) {
    event.preventDefault(); setNotice('')
    const validation = validateSettings(draft)
    setErrors(validation)
    if (validation.length) return
    const result = saveSettings(draft, accountId)
    if (!result.ok) { setNotice(result.error); return }
    if (draft.restaurantName.trim() !== domain.settings.restaurantName) {
      const renamed = renameRestaurant(draft.restaurantName, accountId)
      if (!renamed.ok) { setNotice(renamed.error); return }
    }
    setErrors([]); setNotice('Restaurant settings saved. Guest menus and unpaid bills update live.')
  }
  return <AdminFrame title="Restaurant settings"><form className="admin-section admin-form admin-settings-form" onSubmit={submit}>
    <div className="admin-settings-layout">
      <div className="admin-settings-main">
        <section className="admin-settings-group"><p className="eyebrow">Brand and billing</p><h2>Restaurant and currency</h2>
          <label>Restaurant name<input value={draft.restaurantName} maxLength={80} onChange={event => update({ restaurantName: event.target.value })} /></label>
          <div className="admin-field-grid"><label>Currency code<input value={draft.currency.code} maxLength={3} onChange={event => { const code = event.target.value.toUpperCase(); update({ currency: { ...draft.currency, code, decimals: currencyDecimals(code) } }) }} /></label><label>Locale<input value={draft.currency.locale} onChange={event => update({ currency: { ...draft.currency, locale: event.target.value } })} /></label></div>
          <p className="admin-field-hint">Prices are stored in minor units.</p>
        </section>
        <section className="admin-settings-group"><p className="eyebrow">Guest checkout</p><h2>Charges and payment</h2>
          <div className="admin-field-grid"><label>Tax %<input type="number" min="0" max="100" step="0.1" value={draft.taxPercent} onChange={event => update({ taxPercent: Number(event.target.value) })} /></label><label>Service charge %<input type="number" min="0" max="100" step="0.1" value={draft.serviceChargePercent} onChange={event => update({ serviceChargePercent: Number(event.target.value) })} /></label><label>Tip options (%)<input value={csv(draft.tipOptions.map(String))} onChange={event => update({ tipOptions: parseCsv(event.target.value).map(Number) })} /></label><label>Payment methods<input value={csv(draft.paymentMethods)} onChange={event => update({ paymentMethods: parseCsv(event.target.value) })} /></label><label>Order number start<input type="number" min="1" step="1" value={draft.orderNumberStart} onChange={event => update({ orderNumberStart: Number(event.target.value) })} /></label></div>
        </section>
      </div>
      <aside className="admin-settings-side">
        <section className="admin-settings-group"><p className="eyebrow">Guest amenities</p><h2>Guest Wi-Fi</h2><div className="admin-field-grid"><label>Network name<input value={draft.wifi.name} onChange={event => update({ wifi: { ...draft.wifi, name: event.target.value } })} /></label><label>Network password<input value={draft.wifi.password} onChange={event => update({ wifi: { ...draft.wifi, password: event.target.value } })} /></label></div></section>
        <section className="admin-settings-group"><p className="eyebrow">Kitchen screen</p><h2>Ticket timing</h2><p className="admin-field-hint">Set when an active ticket is labelled as needing attention or late.</p><div className="admin-field-grid"><label>Warn after (minutes)<input type="number" min="0" step="0.5" value={draft.kitchen.warnMin} onChange={event => update({ kitchen: { ...draft.kitchen, warnMin: Number(event.target.value) } })} /></label><label>Late after (minutes)<input type="number" min="0" step="0.5" value={draft.kitchen.lateMin} onChange={event => update({ kitchen: { ...draft.kitchen, lateMin: Number(event.target.value) } })} /></label></div></section>
      </aside>
    </div>
    {errors.length > 0 && <ul className="error-text" role="alert">{errors.map(error => <li key={error}>{error}</li>)}</ul>}{notice && <p className="admin-notice" role="status">{notice}</p>}<footer className="admin-settings-footer"><span>Changes apply to guest menus and unpaid bills.</span><button className="primary-button" type="submit">Save settings</button></footer>
  </form></AdminFrame>
}

export function AdminDemo() {
  const settings = useDineOrbitStore(state => state.domain.settings)
  const accountId = useDineOrbitStore(state => state.sessionAccountId)
  const saveSettings = useDineOrbitStore(state => state.saveSettings)
  const resetDemo = useDineOrbitStore(state => state.resetDemo)
  const [confirmReset, setConfirmReset] = useState(false)
  const [notice, setNotice] = useState('')
  function change(patch: Partial<RestaurantSettings['demo']>) {
    const result = saveSettings({ ...settings, demo: { ...settings.demo, ...patch } }, accountId)
    setNotice(result.ok ? 'Demo control updated.' : result.error)
  }
  return <AdminFrame title="Demo controls"><section className="admin-section admin-form"><h2>Demo behavior</h2><label>Presenter speed<select value={settings.demo.speed} onChange={event => change({ speed: Number(event.target.value) as 1 | 12 })}><option value={1}>1×</option><option value={12}>12×</option></select></label><label className="admin-toggle"><input type="checkbox" checked={settings.demo.ambientEnabled} onChange={event => change({ ambientEnabled: event.target.checked })} /> Ambient activity</label><p>Ambient guests create temporary activity from the configured tables and menu.</p><label className="admin-toggle"><input type="checkbox" checked={settings.demo.autopilot} onChange={event => change({ autopilot: event.target.checked })} /> Waiter and cook autopilot</label><p>Autopilot advances eligible demo orders while enabled.</p>{notice && <p className="admin-notice" role="status">{notice}</p>}</section><section className="admin-section admin-reset"><h2>Restart demo</h2><p>Restore seeded restaurant data and clear demo activity from this browser’s synced tabs.</p>{!confirmReset ? <button className="quiet-button" type="button" onClick={() => setConfirmReset(true)}>Reset demo…</button> : <div className="workspace-actions"><span>Reset all demo data?</span><button className="primary-button" type="button" onClick={() => { resetDemo(); setConfirmReset(false) }}>Confirm reset</button><button className="quiet-button" type="button" onClick={() => setConfirmReset(false)}>Cancel</button></div>}</section></AdminFrame>
}

type StaffDraft = Omit<StaffAccount, 'active'>
const emptyStaff = (tenantId: string): StaffDraft => ({ id: `staff:${globalThis.crypto.randomUUID()}`, username: '', name: '', email: '', password: '', role: 'Waiter', tenantId, tableIds: [], stationIds: [] })
function staffDraft(person: StaffAccount): StaffDraft {
  return { id: person.id, username: person.username, name: person.name, email: person.email, password: person.password, role: person.role, tenantId: person.tenantId, tableIds: [...person.tableIds], stationIds: [...person.stationIds] }
}

export function AdminStaff() {
  const domain = useDineOrbitStore(state => state.domain)
  const accountId = useDineOrbitStore(state => state.sessionAccountId)
  const saveStaff = useDineOrbitStore(state => state.saveStaff)
  const removeStaff = useDineOrbitStore(state => state.removeStaff)
  const admin = selectStaffById(domain, accountId)
  const [draft, setDraft] = useState<StaffDraft>(() => emptyStaff(domain.tenantId))
  const [editingId, setEditingId] = useState<string>()
  const [errors, setErrors] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const staff = useMemo(() => Object.values(domain.staff).filter(person => person.tenantId === domain.tenantId).sort((a, b) => a.name.localeCompare(b.name)), [domain.staff, domain.tenantId])
  const activeStations = useMemo(() => Object.values(domain.stations).filter(station => !station.archived), [domain.stations])
  function edit(person: StaffAccount) { setDraft(staffDraft(person)); setEditingId(person.id); setErrors([]); setNotice('') }
  function submit(event: FormEvent) {
    event.preventDefault(); setNotice('')
    const validation = validateStaffSave(domain, draft); setErrors(validation)
    if (validation.length) return
    const result = saveStaff(draft, admin?.id)
    setNotice(result.ok ? 'Staff account saved.' : result.error)
    if (result.ok) { setDraft(emptyStaff(domain.tenantId)); setEditingId(undefined); setErrors([]) }
  }
  function toggle(person: StaffAccount) {
    if (person.active) {
      if (isLastActiveAdmin(domain, person.id)) { setNotice('The last active Admin cannot be deactivated.'); return }
      const result = removeStaff(person.id, admin?.id); setNotice(result.ok ? `${person.name} deactivated.` : result.error)
    } else {
      const account = staffDraft(person)
      const validation = validateStaffSave(domain, account); if (validation.length) { setNotice(validation.join(' ')); return }
      const result = saveStaff(account, admin?.id); setNotice(result.ok ? `${person.name} activated.` : result.error)
    }
  }
  return <AdminFrame title="Staff accounts"><div className="admin-staff-layout"><section className="admin-section admin-team-section"><header className="admin-section-heading"><div><p className="eyebrow">Access roster</p><h2>Restaurant team</h2></div><span>{staff.filter(person => person.active).length} active</span></header><p>Demo accounts for this restaurant. Select a person to edit their role or access.</p><div className="admin-staff-list">{staff.map(person => <article className={`admin-staff-row${editingId === person.id ? ' is-editing' : ''}`} key={person.id}><div><strong>{person.name}</strong><span>{person.role} · {person.username}</span><span className={`admin-account-state${person.active ? ' is-active' : ''}`}>{person.active ? 'Active' : 'Inactive'}</span></div><button className="quiet-button" type="button" onClick={() => edit(person)}>{editingId === person.id ? 'Selected' : 'Edit'}</button><button className="quiet-button" type="button" disabled={person.role === 'Admin' && person.active && isLastActiveAdmin(domain, person.id)} onClick={() => toggle(person)}>{person.active ? 'Deactivate' : 'Activate'}</button></article>)}</div></section><form className="admin-section admin-form admin-staff-editor" onSubmit={submit}><p className="eyebrow">{editingId ? 'Update access' : 'New access'}</p><h2>{editingId ? 'Edit staff account' : 'Add staff account'}</h2><div className="admin-field-grid"><label>Name<input required value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label><label>User ID<input required autoComplete="off" value={draft.username} onChange={event => setDraft(current => ({ ...current, username: event.target.value }))} /></label><label>Email<input required type="email" value={draft.email} onChange={event => setDraft(current => ({ ...current, email: event.target.value }))} /></label><label>Password<input required autoComplete="new-password" value={draft.password} onChange={event => setDraft(current => ({ ...current, password: event.target.value }))} /></label><label>Role<select value={draft.role} onChange={event => setDraft(current => ({ ...current, role: event.target.value as Role }))}>{roles.map(role => <option key={role}>{role}</option>)}</select></label></div>{draft.role === 'Cook' && <fieldset className="admin-station-options"><legend>Kitchen stations</legend>{activeStations.map(station => <label className="admin-toggle" key={station.id}><input type="checkbox" checked={draft.stationIds.includes(station.id)} onChange={event => setDraft(current => ({ ...current, stationIds: event.target.checked ? [...new Set([...current.stationIds, station.id])] : current.stationIds.filter(id => id !== station.id) }))} />{station.name}</label>)}{activeStations.length === 0 && <p>No active kitchen stations are configured.</p>}</fieldset>}{errors.length > 0 && <ul className="error-text" role="alert">{errors.map(error => <li key={error}>{error}</li>)}</ul>}{notice && <p className="admin-notice" role="status">{notice}</p>}<div className="workspace-actions"><button className="primary-button" type="submit">Save staff account</button>{editingId && <button className="quiet-button" type="button" onClick={() => { setDraft(emptyStaff(domain.tenantId)); setEditingId(undefined); setErrors([]) }}>Cancel edit</button>}</div></form></div></AdminFrame>
}
