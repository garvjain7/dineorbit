import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import type { CartLine } from '../../core/menu'
import { selectCart, selectDishSheet, selectGuestMenu } from '../../core/menu'
import { formatMoney } from '../../core/money'
import { selectDefaultTable, selectRestaurantName, selectVisitBill } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'

export function GuestMenu() {
  const domain = useDineOrbitStore(state => state.domain)
  const placeOrder = useDineOrbitStore(state => state.placeOrder)
  const startSession = useDineOrbitStore(state => state.startSession)
  const [search] = useSearchParams()
  const { table: routeTable } = useParams()
  const requestedTable = routeTable ?? search.get('table') ?? undefined
  const table = requestedTable
    ? Object.values(domain.tables).find(candidate => !candidate.archived && (candidate.id === requestedTable || candidate.name === requestedTable))
    : selectDefaultTable(domain)
  const restaurantName = selectRestaurantName(domain, search.get('r') ?? undefined)
  const dishes = selectGuestMenu(domain)
  const [cart, setCart] = useState<CartLine[]>([])
  const [sheetId, setSheetId] = useState<string>()
  const [half, setHalf] = useState(false)
  const [visitId, setVisitId] = useState<string>()
  const [orderId, setOrderId] = useState<string>()
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const cartResult = selectCart(domain, cart)
  const dishSheet = selectDishSheet(domain, sheetId)
  const bill = orderId ? selectVisitBill(domain, domain.orders[orderId]?.visitId ?? '') : undefined
  const categoryName = (id: string) => domain.settings.categories.find(category => category.id === id)?.name ?? ''

  useEffect(() => {
    if (!table) return
    const handle = globalThis.setTimeout(() => setVisitId(domain.openVisitByTable[table.id] ?? startSession(table.id)), 0)
    return () => globalThis.clearTimeout(handle)
  }, [table, domain.openVisitByTable, startSession])

  function addDish(itemId: string, isHalf = false) {
    setCart(current => {
      const existing = current.find(line => line.itemId === itemId && Boolean(line.half) === isHalf)
      return existing ? current.map(line => line.itemId === itemId && Boolean(line.half) === isHalf ? { ...line, quantity: line.quantity + 1 } : line) : [...current, { itemId, quantity: 1, ...(isHalf ? { half: true } : {}) }]
    })
    setMessage('Added to your order.')
  }
  function submitOrder() {
    if (!table || !visitId) return
    const result = placeOrder(cart, table.id, visitId)
    if (result.ok) { setOrderId(result.value); setCart([]); setMessage('Order placed.') }
    else setMessage(result.error)
  }

  if (!table) return <main className="guest-page"><h1>Table not found</h1></main>
  return <main className="guest-page">
    <header className="guest-header"><p className="eyebrow">{table.name}</p><h1>{restaurantName}</h1><p>Choose something you’ll enjoy.</p><a href="/login">Staff login</a></header>
    <label className="search-field">Search dishes<input type="search" placeholder="Search dishes" aria-label="Search dishes" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <section className="guest-menu" aria-label="Menu">
      {dishes.filter(item => `${item.name} ${item.description ?? ''} ${categoryName(item.categoryId)}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item => <article className={`guest-dish${item.available ? '' : ' is-unavailable'}`} key={item.id}>
        <button type="button" className="dish-details" onClick={() => { setHalf(false); setSheetId(item.id) }} disabled={!item.available}>
          <span><strong>{item.name}</strong><small>{item.description ?? categoryName(item.categoryId)}</small></span><span className="dish-price">{formatMoney(item.price, domain.settings.currency)}</span>
        </button>
        <button type="button" className="add-button" aria-label={item.available ? `Add ${item.name}` : `${item.name} unavailable`} disabled={!item.available} onClick={() => addDish(item.id)}>{item.available ? 'Add' : 'Unavailable'}</button>
      </article>)}
    </section>
    {cart.length > 0 && <section className="cart-panel" aria-label="Your cart"><h2>Your order</h2>{cart.map(line => {
      const resolved = cartResult.lines.find(item => item.item.id === line.itemId && item.half === Boolean(line.half))
      const blocked = cartResult.blocked.find(item => item.itemId === line.itemId)
      return <p key={`${line.itemId}-${line.half ? 'half' : 'full'}`}>{resolved ? `${line.quantity} × ${resolved.item.name}${line.half ? ' (Half)' : ''} · ${formatMoney(resolved.total, domain.settings.currency)}` : blocked?.reason}</p>
    })}<p className="cart-total">Total <strong>{formatMoney(cartResult.subtotal, domain.settings.currency)}</strong></p>
      {cartResult.blocked.map(item => <p className="error-text" key={item.itemId}>{item.reason}</p>)}
      <button type="button" className="primary-button" disabled={!cartResult.canPlace} onClick={submitOrder}>Place order</button>
    </section>}
    {orderId && <section className="bill-panel" aria-live="polite"><h2>Order placed</h2><p>{orderId}</p><p data-testid="frozen-bill">Your bill <strong>{formatMoney(bill?.total ?? 0, domain.settings.currency)}</strong></p></section>}
    <p className="form-status" role="status">{message}</p>
    {dishSheet && <div className="sheet-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSheetId(undefined) }}><section className="dish-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><button className="close-button" type="button" aria-label="Close dish details" onClick={() => setSheetId(undefined)}>Close</button><p className="eyebrow">{categoryName(dishSheet.categoryId)}</p><h2 id="sheet-title">{dishSheet.name}</h2><p>{dishSheet.description}</p><p>{formatMoney(dishSheet.price, domain.settings.currency)} · {dishSheet.prepMinutes} min</p>{dishSheet.allergens?.length ? <p>Allergens: {dishSheet.allergens.join(', ')}</p> : null}{dishSheet.spice && <p>Spice: {dishSheet.spice}</p>}{dishSheet.halfPrice && <fieldset className="size-options"><legend>Serving size</legend><label><input type="radio" name="serving-size" checked={half} onChange={() => setHalf(true)} />Half · {formatMoney(dishSheet.halfPrice, domain.settings.currency)}</label><label><input type="radio" name="serving-size" checked={!half} onChange={() => setHalf(false)} />Full · {formatMoney(dishSheet.price, domain.settings.currency)}</label></fieldset>}<button className="primary-button" type="button" onClick={() => { addDish(dishSheet.id, half && Boolean(dishSheet.halfPrice)); setSheetId(undefined) }}>Add to order</button></section></div>}
  </main>
}
