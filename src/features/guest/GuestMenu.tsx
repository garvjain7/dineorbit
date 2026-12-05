import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { CartLine } from '../../core/menu'
import { formatMoney } from '../../core/money'
import { selectGuestDishView, selectGuestHelp, selectGuestMenuView, selectGuestOrderConfirmation, selectGuestOrderStatus, selectOpenVisitId, selectTableByNumber } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'
import { LiveUpdateToast } from '../../ui/LiveUpdateToast'

type GuestStage = 'menu' | 'cart' | 'placed' | 'help'

function DishIllustration() {
  return <svg className="dish-illustration" viewBox="0 0 120 88" role="img" aria-label="Illustration of a plated dish">
    <ellipse cx="60" cy="64" rx="49" ry="15" fill="currentColor" opacity=".08" />
    <path d="M19 43c4 19 18 29 41 29s37-10 41-29H19Z" fill="currentColor" opacity=".14" />
    <ellipse cx="60" cy="42" rx="41" ry="20" fill="currentColor" opacity=".2" />
    <ellipse cx="60" cy="39" rx="32" ry="14" fill="currentColor" opacity=".22" />
    <path d="M43 39c4-10 13-12 19-5 5-6 14-4 17 3-6 9-14 12-23 10-6-1-10-4-13-8Z" fill="currentColor" opacity=".74" />
    <path d="M60 39c-1-8 4-14 12-15M60 39c-7-6-14-5-19-1M61 39c5-4 11-4 17-2" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
}

export function GuestMenu() {
  const store = useDineOrbitStore
  const placeOrder = store(state => state.placeOrder)
  const startSession = store(state => state.startSession)
  const callForHelp = store(state => state.callForHelp)
  const domain = store(state => state.domain)
  const [search] = useSearchParams()
  const { table: routeTable } = useParams()
  const tableRef = routeTable ?? search.get('table') ?? undefined
  const [cartLines, setCartLines] = useState<CartLine[]>([])
  const [stage, setStage] = useState<GuestStage>('menu')
  const [categoryId, setCategoryId] = useState('all')
  const [query, setQuery] = useState('')
  const [sheetId, setSheetId] = useState<string>()
  const [sheetHalf, setSheetHalf] = useState(false)
  const [visitId, setVisitId] = useState<string>()
  const [sessionTableId, setSessionTableId] = useState<string>()
  const [tableNumber, setTableNumber] = useState('')
  const [orderId, setOrderId] = useState<string>()
  const [tracking, setTracking] = useState(false)
  const [message, setMessage] = useState('')
  const view = selectGuestMenuView(domain, tableRef, search.get('r') ?? undefined, categoryId, query, cartLines)
  const sheet = selectGuestDishView(domain, sheetId)
  const confirmation = selectGuestOrderConfirmation(domain, orderId)
  const orderStatus = selectGuestOrderStatus(domain, tracking ? orderId : undefined)
  const guestTableId = confirmation?.tableId ?? view.table?.id
  const guestHelp = selectGuestHelp(domain, guestTableId)
  const cartTableNumber = Number(tableNumber)
  const cartTable = selectTableByNumber(domain, cartTableNumber)
  const cartVisitId = cartTable?.id === sessionTableId ? visitId : undefined

  useEffect(() => {
    if (!sheetId || sheet) return
    const handle = globalThis.setTimeout(() => setSheetId(current => current === sheetId ? undefined : current), 0)
    return () => globalThis.clearTimeout(handle)
  }, [sheet, sheetId])
  useEffect(() => {
    if (!sheet) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setSheetId(undefined) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sheet])

  function addItem(itemId: string, half = false) {
    setCartLines(current => {
      const existing = current.find(line => line.itemId === itemId && Boolean(line.half) === half)
      return existing
        ? current.map(line => line.itemId === itemId && Boolean(line.half) === half ? { ...line, quantity: line.quantity + 1 } : line)
        : [...current, { itemId, quantity: 1, ...(half ? { half: true } : {}) }]
    })
    setMessage('Added to your order.')
  }

  function changeQuantity(itemId: string, half: boolean, change: number) {
    setCartLines(current => current.flatMap(line => {
      if (line.itemId !== itemId || Boolean(line.half) !== half) return [line]
      const quantity = line.quantity + change
      return quantity > 0 ? [{ ...line, quantity }] : []
    }))
  }

  function submitOrder() {
    if (!cartTable || !cartVisitId) return
    const result = placeOrder(cartLines, cartTable.id, cartVisitId)
    if (result.ok) {
      setOrderId(result.value)
      setTracking(false)
      setCartLines([])
      setStage('placed')
      setMessage('')
    } else setMessage(result.error)
  }
  function confirmTableNumber() {
    if (!cartTable) return
    const currentState = useDineOrbitStore.getState().domain
    const activeVisitId = selectOpenVisitId(currentState, cartTable.id)
    const confirmedVisitId = activeVisitId ?? (currentState.occupiedVisitByTable[cartTable.id] ? undefined : startSession(cartTable.id))
    if (!confirmedVisitId) {
      setMessage('This table is still in use. Please check the number or ask a waiter for help.')
      return
    }
    setSessionTableId(cartTable.id)
    setVisitId(confirmedVisitId)
    setMessage('Table number confirmed.')
  }
  function requestHelp(kind: 'call' | 'water' | 'napkins' | 'bill') {
    if (!guestTableId) return
    const result = callForHelp(guestTableId, kind)
    setMessage(result.ok ? 'Your request has been sent.' : result.error)
  }

  if (!view.table) return <main className="guest-page"><section className="guest-empty"><p className="eyebrow">DineOrbit</p><h1>Table not found</h1><p>Check the table link and try again.</p><Link className="quiet-link" to="/login">Login</Link></section></main>

  return <main className="guest-page">
    <LiveUpdateToast role="Guest" guestTableId={guestTableId} />
    <header className="guest-header">
      <div className="guest-header-row"><div><p className="eyebrow">{view.table.name}</p><h1>{view.restaurantName}</h1></div><Link className="staff-login-link" to="/login">Login</Link></div>
      {stage === 'menu' && <p>Choose something you’ll enjoy.</p>}
    </header>

    {stage === 'menu' && <>
      <label className="search-field"><span>Search the menu</span><input type="search" placeholder="Dish or ingredient" aria-label="Search the menu" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <nav className="category-filter" aria-label="Menu categories">
        <button type="button" className={categoryId === 'all' ? 'category-chip is-selected' : 'category-chip'} aria-pressed={categoryId === 'all'} onClick={() => setCategoryId('all')}>All</button>
        {view.categories.map(category => <button type="button" className={categoryId === category.id ? 'category-chip is-selected' : 'category-chip'} aria-pressed={categoryId === category.id} key={category.id} onClick={() => setCategoryId(category.id)}>{category.name}</button>)}
      </nav>
      <section className="guest-menu" aria-label="Menu">
        {view.items.map(item => <article className={`guest-dish${item.available ? '' : ' is-unavailable'}`} key={item.id}>
          <button type="button" className="dish-details" onClick={() => { setSheetHalf(false); setSheetId(item.id) }} disabled={!item.available} aria-label={`View ${item.name}`}>
            <DishIllustration />
            <span className="dish-description"><strong>{item.name}</strong><small>{item.description ?? ''}</small><span className="dish-price">{formatMoney(item.price, view.currency)}</span></span>
          </button>
          <button type="button" className="add-button" aria-label={item.available ? `Add ${item.name}` : `${item.name} unavailable`} disabled={!item.available} onClick={() => addItem(item.id)}>{item.available ? 'Add' : 'Unavailable'}</button>
        </article>)}
        {view.items.length === 0 && <p className="guest-empty-result">No dishes match. Try another search or category.</p>}
      </section>
      {cartLines.length > 0 && <div className="cart-dock"><div><strong>Your order</strong><span>{view.cart.lines.length} item types · {formatMoney(view.cart.subtotal, view.currency)}</span></div><button type="button" className="primary-button" disabled={!view.cart.canPlace} onClick={() => setStage('cart')}>Review order</button></div>}
    </>}

    {stage === 'cart' && <section className="cart-screen" aria-labelledby="cart-title">
      <button className="back-link" type="button" onClick={() => setStage('menu')}>← Menu</button>
      <p className="eyebrow">Order details</p><h2 id="cart-title">Review your order</h2>
      <label className="table-number-field"><span>Enter your table number</span><input type="number" inputMode="numeric" min="1" step="1" required aria-label="Enter your table number" value={tableNumber} disabled={Boolean(cartVisitId)} onChange={event => { setTableNumber(event.target.value); setSessionTableId(undefined); setVisitId(undefined); setMessage('') }} /></label>
      {cartTable && <p className="table-number-confirmation">Ordering for table {cartTableNumber} · {cartTable.name}</p>}
      {tableNumber && !cartTable && <p className="error-text" role="status">Enter a table number shown at your table.</p>}
      {!cartVisitId && <button type="button" className="quiet-button" disabled={!cartTable} onClick={confirmTableNumber}>Confirm table number</button>}
      {cartVisitId && <p className="form-status" role="status">Table confirmed. Your order will be sent to this table.</p>}
      <div className="cart-lines">{cartLines.map(line => {
        const item = view.cart.lines.find(entry => entry.item.id === line.itemId && entry.half === Boolean(line.half))
        const blocked = view.cart.blocked.find(entry => entry.itemId === line.itemId)
        return <article className="cart-line" key={`${line.itemId}-${line.half ? 'half' : 'full'}`}>
          <div className="cart-line-copy"><strong>{item?.item.name ?? line.itemId}</strong><span>{line.half ? 'Half' : 'Full'} · {item ? formatMoney(item.unitPrice, view.currency) : blocked?.reason}</span></div>
          <div className="quantity-control" aria-label={`Quantity of ${item?.item.name ?? line.itemId}`}><button type="button" aria-label={`Remove one ${item?.item.name ?? line.itemId}`} onClick={() => changeQuantity(line.itemId, Boolean(line.half), -1)}>−</button><span aria-live="polite">{line.quantity}</span><button type="button" aria-label={`Add one ${item?.item.name ?? line.itemId}`} onClick={() => changeQuantity(line.itemId, Boolean(line.half), 1)}>+</button></div>
          <strong className="cart-line-total">{item ? formatMoney(item.total, view.currency) : 'Unavailable'}</strong>
          {blocked && <p className="error-text">{blocked.reason}</p>}
        </article>
      })}</div>
      <div className="cart-total-row"><span>Subtotal</span><strong>{formatMoney(view.cart.subtotal, view.currency)}</strong></div>
      <p className="cart-note">Your order is sent to the kitchen when you place it.</p>
      <button type="button" className="primary-button place-order-button" disabled={!view.cart.canPlace || !cartTable || !cartVisitId} onClick={submitOrder}>Place order</button>
      {message && <p className="error-text" role="status">{message}</p>}
    </section>}

    {stage === 'placed' && confirmation && <section className="placed-screen" aria-labelledby="placed-title" aria-live="polite">
      <div className="placed-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="m12 25 8 8 17-18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
      <p className="eyebrow">Order confirmed</p><h2 id="placed-title">Your order is placed</h2>
      <p className="placed-intro">The kitchen has your order. We’ll keep you updated here.</p>
      <div className="placed-summary"><div><span>Table</span><strong>{confirmation.tableName}</strong></div><div><span>Order</span><strong>#{confirmation.orderNumber}</strong></div><div><span>Items</span><strong>{confirmation.itemCount}</strong></div><div><span>Total</span><strong data-testid="frozen-bill">{formatMoney(confirmation.total, confirmation.currency)}</strong></div></div>
      <p className="placed-restaurant">{confirmation.restaurantName}</p>
      <button type="button" className="primary-button" onClick={() => setTracking(true)}>{tracking ? 'Order updates on' : 'Track order'}</button>
      {orderStatus && <div className="order-status" role="status"><span className="status-dot" aria-hidden="true" /><div><strong>{orderStatus.label}</strong><p>{orderStatus.detail}</p></div></div>}
      <button type="button" className="guest-help-link" onClick={() => { setMessage(''); setStage('help') }}>Need something?</button>
    </section>}

    {stage === 'help' && <section className="help-screen" aria-labelledby="help-title">
      <button className="back-link" type="button" onClick={() => { setMessage(''); setStage('placed') }}>← Order status</button>
      <p className="eyebrow">Table service</p><h2 id="help-title">Need something?</h2>
      <p className="help-intro">Send a request to the team and we’ll update you here.</p>
      <button className="call-waiter-button" type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('call')} aria-label="Call waiter">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span>{guestHelp?.kindLabel === 'Waiter requested' ? 'Waiter requested' : 'Call waiter'}</span>
      </button>
      <div className="guest-quick-requests" aria-label="Quick table requests">
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('water')}>Water</button>
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('napkins')}>Napkins</button>
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('bill')}>Bill</button>
      </div>
      {guestHelp && <div className="guest-help-status" role="status"><span className="status-dot" aria-hidden="true" /><div><strong>{guestHelp.statusLabel}</strong><p>{guestHelp.kindLabel}</p></div></div>}
      {message && <p className="form-status" role="status">{message}</p>}
    </section>}

    {stage === 'menu' && <p className="form-status" role="status">{message}</p>}

    {sheet && stage === 'menu' && <div className="sheet-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSheetId(undefined) }}>
      <section className="dish-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <button className="close-button" type="button" aria-label="Close dish details" onClick={() => setSheetId(undefined)}>Close</button>
        <DishIllustration /><p className="eyebrow">{sheet.categoryName}</p><h2 id="sheet-title">{sheet.item.name}</h2><p className="sheet-description">{sheet.item.description}</p>
        <p className="sheet-price">{formatMoney(sheet.item.price, sheet.currency)} <span>· {sheet.item.prepMinutes} min</span></p>
        {sheet.item.allergens?.length ? <p className="sheet-meta">Allergens: {sheet.item.allergens.join(', ')}</p> : null}
        {sheet.item.spice && <p className="sheet-meta">Spice: {sheet.item.spice}</p>}
        {sheet.item.halfPrice && <fieldset className="size-options"><legend>Serving size</legend><label><input type="radio" name="serving-size" checked={sheetHalf} onChange={() => setSheetHalf(true)} />Half · {formatMoney(sheet.item.halfPrice, sheet.currency)}</label><label><input type="radio" name="serving-size" checked={!sheetHalf} onChange={() => setSheetHalf(false)} />Full · {formatMoney(sheet.item.price, sheet.currency)}</label></fieldset>}
        <button className="primary-button" type="button" onClick={() => { addItem(sheet.item.id, sheetHalf && Boolean(sheet.item.halfPrice)); setSheetId(undefined) }}>Add to order</button>
      </section>
    </div>}
  </main>
}
