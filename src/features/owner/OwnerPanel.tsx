import { useState, type FormEvent } from 'react'
import type { EditableMenuItem } from '../../core/events'
import { formatMoney, parseMajorAmount } from '../../core/money'
import { selectKitchenColumns } from '../../core/selectors'
import { selectOwnerMenu } from '../../core/menu'
import { useDineOrbitStore } from '../../core/store'

const slug = (value: string) => value.toLocaleLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function OwnerPanel() {
  const domain = useDineOrbitStore(state => state.domain)
  const addDish = useDineOrbitStore(state => state.addDish)
  const editDish = useDineOrbitStore(state => state.editDish)
  const setAvailability = useDineOrbitStore(state => state.setAvailability)
  const archiveDish = useDineOrbitStore(state => state.archiveDish)
  const renameRestaurant = useDineOrbitStore(state => state.renameRestaurant)
  const resetDemo = useDineOrbitStore(state => state.resetDemo)
  const dishes = selectOwnerMenu(domain)
  const columns = selectKitchenColumns(domain)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [status, setStatus] = useState('')
  const firstCategory = domain.settings.categories[0]?.id ?? ''
  const firstStation = Object.values(domain.stations).find(station => !station.archived)?.id ?? ''
  const [newDish, setNewDish] = useState({ name: '', price: '', halfPrice: '', categoryId: firstCategory, stationId: firstStation, prepMinutes: '' })

  function savePrice(item: typeof dishes[number]) {
    const price = parseMajorAmount(prices[item.id] ?? String(item.price / (10 ** domain.settings.currency.decimals)), domain.settings.currency)
    if (!price) { setStatus('Enter a valid positive price.'); return }
    const result = editDish({ ...item, price })
    setStatus(result.ok ? `${item.name} saved.` : result.error)
  }
  function submitNewDish(event: FormEvent) {
    event.preventDefault()
    const price = parseMajorAmount(newDish.price, domain.settings.currency)
    const halfPrice = newDish.halfPrice ? parseMajorAmount(newDish.halfPrice, domain.settings.currency) : undefined
    if (!price || (newDish.halfPrice && !halfPrice)) { setStatus('Enter valid positive prices.'); return }
    const item: EditableMenuItem = { id: slug(newDish.name), name: newDish.name, price, categoryId: newDish.categoryId, stationId: newDish.stationId, prepMinutes: Number(newDish.prepMinutes), halfPrice }
    const result = addDish(item)
    setStatus(result.ok ? `${item.name} added.` : result.error)
    if (result.ok) setNewDish({ name: '', price: '', halfPrice: '', categoryId: firstCategory, stationId: firstStation, prepMinutes: '' })
  }

  return <main className="staff-page">
    <header className="page-header"><div><p className="eyebrow">{domain.settings.restaurantName} · Owner</p><h1>Menu and live kitchen</h1></div><button className="quiet-button" type="button" onClick={resetDemo}>Restart demo</button></header>
    <section className="owner-section" aria-labelledby="rename-title"><h2 id="rename-title">Restaurant name</h2><form className="inline-form" onSubmit={event => { event.preventDefault(); const result = renameRestaurant(name); setStatus(result.ok ? 'Restaurant name updated.' : result.error) }}><label className="sr-only" htmlFor="restaurant-name">Restaurant name</label><input id="restaurant-name" value={name} onChange={event => setName(event.target.value)} placeholder="New restaurant name" /><button type="submit">Save name</button></form></section>
    <section className="owner-section" aria-labelledby="menu-title"><h2 id="menu-title">Menu</h2><div className="owner-dishes">{dishes.map(item => <article className={`owner-dish${item.archived ? ' is-archived' : ''}`} key={item.id}>
      <div className="dish-copy"><h3>{item.name}</h3><p>{domain.settings.categories.find(category => category.id === item.categoryId)?.name} · {domain.stations[item.stationId]?.name} · {item.prepMinutes} min</p><p>{item.archived ? 'Archived' : item.available ? 'Available' : 'Unavailable'}</p></div>
      {!item.archived && <div className="dish-edit"><label className="sr-only" htmlFor={`price-${item.id}`}>Price for {item.name}</label><input id={`price-${item.id}`} data-testid={`price-${item.id}`} type="number" min={1 / (10 ** domain.settings.currency.decimals)} step={1 / (10 ** domain.settings.currency.decimals)} value={prices[item.id] ?? String(item.price / (10 ** domain.settings.currency.decimals))} onChange={event => setPrices(current => ({ ...current, [item.id]: event.target.value }))} /><span>{formatMoney(item.price, domain.settings.currency)}</span><button type="button" onClick={() => savePrice(item)}>Save price</button><button type="button" className="quiet-button" onClick={() => setAvailability(item.id, !item.available)}>{item.available ? 'Mark unavailable' : 'Mark available'}</button><button type="button" className="quiet-button" onClick={() => archiveDish(item.id)}>Archive</button></div>}
    </article>)}</div></section>
    <section className="owner-section" aria-labelledby="add-title"><h2 id="add-title">Add a dish</h2><form className="add-dish-form" onSubmit={submitNewDish}>
      <label>Dish name<input data-testid="new-dish-name" value={newDish.name} required onChange={event => setNewDish(current => ({ ...current, name: event.target.value }))} /></label>
      <label>Price<input data-testid="new-dish-price" type="number" min={1 / (10 ** domain.settings.currency.decimals)} step={1 / (10 ** domain.settings.currency.decimals)} value={newDish.price} required onChange={event => setNewDish(current => ({ ...current, price: event.target.value }))} /></label>
      <label>Half price (optional)<input data-testid="new-dish-half-price" type="number" min={1 / (10 ** domain.settings.currency.decimals)} step={1 / (10 ** domain.settings.currency.decimals)} value={newDish.halfPrice} onChange={event => setNewDish(current => ({ ...current, halfPrice: event.target.value }))} /></label>
      <label>Category<select data-testid="new-dish-category" value={newDish.categoryId} onChange={event => setNewDish(current => ({ ...current, categoryId: event.target.value }))}>{domain.settings.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Station<select data-testid="new-dish-station" value={newDish.stationId} onChange={event => setNewDish(current => ({ ...current, stationId: event.target.value }))}>{Object.values(domain.stations).filter(station => !station.archived).map(station => <option key={station.id} value={station.id}>{station.name}</option>)}</select></label>
      <label>Prep minutes<input data-testid="new-dish-prep" type="number" min="1" step="1" value={newDish.prepMinutes} required onChange={event => setNewDish(current => ({ ...current, prepMinutes: event.target.value }))} /></label><button type="submit">Add dish</button>
    </form><p className="form-status" role="status">{status}</p></section>
    <section className="owner-section kitchen-preview" aria-labelledby="kitchen-title"><h2 id="kitchen-title">Kitchen screen</h2><div className="station-columns">{columns.map(column => <section className="station-column" data-testid={`station-${column.id}`} key={column.id}><h3>{column.name}</h3>{column.tickets.map(ticket => ticket.itemIds.map(itemId => { const item = domain.orders[ticket.orderId]?.items.find(line => line.id === itemId); return item ? <p key={`${ticket.id}-${item.id}`}>{item.quantity} × {item.name}</p> : null }))}</section>)}</div></section>
  </main>
}
