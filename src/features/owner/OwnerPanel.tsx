import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { EditableMenuItem } from '../../core/events'
import { formatMoney, parseMajorAmount } from '../../core/money'
import { selectOwnerManagement, selectWorkspaceIdentity } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'

export function OwnerPanel() {
  const navigate = useNavigate()
  const domain = useDineOrbitStore(state => state.domain)
  const sessionAccountId = useDineOrbitStore(state => state.sessionAccountId)
  const addDish = useDineOrbitStore(state => state.addDish)
  const editDish = useDineOrbitStore(state => state.editDish)
  const setAvailability = useDineOrbitStore(state => state.setAvailability)
  const archiveDish = useDineOrbitStore(state => state.archiveDish)
  const renameRestaurant = useDineOrbitStore(state => state.renameRestaurant)
  const signOut = useDineOrbitStore(state => state.signOut)
  const management = selectOwnerManagement(domain)
  const identity = selectWorkspaceIdentity(domain, sessionAccountId)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [dishDetails, setDishDetails] = useState<Record<string, { name: string; description: string; allergens: string; spice: string; halfPrice: string; categoryId: string }>>({})
  const [name, setName] = useState('')
  const [status, setStatus] = useState('')
  const firstCategory = management.categories[0]?.id ?? ''
  const firstStation = management.stations[0]?.id ?? ''
  const [newDish, setNewDish] = useState({ name: '', price: '', halfPrice: '', categoryId: firstCategory, stationId: firstStation, prepMinutes: '' })

  function savePrice(item: typeof management.dishes[number]) {
    const price = parseMajorAmount(prices[item.id] ?? String(item.price / (10 ** management.currency.decimals)), management.currency)
    if (!price) { setStatus('Enter a valid positive price.'); return }
    const result = editDish({ id: item.id, name: item.name, description: item.description, allergens: item.allergens, spice: item.spice, halfPrice: item.halfPrice, price, categoryId: item.categoryId, stationId: item.stationId, prepMinutes: item.prepMinutes })
    setStatus(result.ok ? `${item.name} saved.` : result.error)
  }
 function saveDetails(item: typeof management.dishes[number], draft: NonNullable<typeof dishDetails[string]>) {
   const halfPrice = draft.halfPrice.trim() ? parseMajorAmount(draft.halfPrice, management.currency) : undefined
   if (!draft.name.trim()) { setStatus('Dish name is required.'); return }
   if (draft.halfPrice.trim() && !halfPrice) { setStatus('Enter a valid half price.'); return }
   const allergens = draft.allergens.split(',').map(value => value.trim()).filter(Boolean)
   const result = editDish({ id: item.id, name: draft.name.trim(), description: draft.description.trim() || undefined, allergens, spice: draft.spice ? draft.spice as EditableMenuItem['spice'] : undefined, halfPrice, price: item.price, categoryId: draft.categoryId, stationId: item.stationId, prepMinutes: item.prepMinutes })
   setStatus(result.ok ? `${draft.name.trim()} details saved.` : result.error)
 }
 function submitNewDish(event: FormEvent) {
   event.preventDefault()
   const price = parseMajorAmount(newDish.price, management.currency)
   const halfPrice = newDish.halfPrice ? parseMajorAmount(newDish.halfPrice, management.currency) : undefined
   if (!price || (newDish.halfPrice && !halfPrice)) { setStatus('Enter valid positive prices.'); return }
   const item: EditableMenuItem = { id: globalThis.crypto.randomUUID(), name: newDish.name, price, categoryId: newDish.categoryId, stationId: newDish.stationId, prepMinutes: Number(newDish.prepMinutes), halfPrice }
   const result = addDish(item)
   setStatus(result.ok ? `${item.name} added.` : result.error)
   if (result.ok) setNewDish({ name: '', price: '', halfPrice: '', categoryId: firstCategory, stationId: firstStation, prepMinutes: '' })
 }

 return <main className="staff-page manager-page owner-page">
    <header className="page-header"><div><p className="eyebrow">{management.restaurantName} · Menu</p><h1>Menu controls</h1><p>Signed in as {identity?.name}</p></div><div className="workspace-actions"><Link className="manager-home-link" to={identity?.role === 'Admin' ? '/admin' : '/manager'}>← {identity?.role === 'Admin' ? 'Admin home' : 'Manager home'}</Link><button className="quiet-button" type="button" onClick={() => { signOut(); navigate('/login') }}>Sign out</button></div></header>
   <nav className="manager-links" aria-label="Manager pages"><Link to="/manager">Floor overview</Link><Link className="is-current" to="/manager/menu" aria-current="page">Menu controls</Link><Link to="/manager/tables">Tables</Link><Link to="/manager/stations">Kitchen stations</Link></nav>
   {identity?.role === 'Admin' && <section className="owner-section" aria-labelledby="rename-title"><h2 id="rename-title">Restaurant name</h2><form className="inline-form" onSubmit={event => { event.preventDefault(); const result = renameRestaurant(name); setStatus(result.ok ? 'Restaurant name updated.' : result.error) }}><label className="sr-only" htmlFor="restaurant-name">Restaurant name</label><input id="restaurant-name" value={name} onChange={event => setName(event.target.value)} placeholder="New restaurant name" /><button type="submit">Save name</button></form></section>}
   <section className="owner-section" aria-labelledby="menu-title"><h2 id="menu-title">Menu</h2><div className="owner-dishes">{management.dishes.map((item, index) => {
     const fieldId = `menu-price-${index}`
     const details = dishDetails[item.id] ?? { name: item.name, description: item.description ?? '', allergens: item.allergens?.join(', ') ?? '', spice: item.spice ?? '', halfPrice: item.halfPrice === undefined ? '' : String(item.halfPrice / (10 ** management.currency.decimals)), categoryId: item.categoryId }
     const updateDetails = (patch: Partial<typeof details>) => setDishDetails(current => ({ ...current, [item.id]: { ...details, ...patch } }))
     return <article className={`owner-dish${item.archived ? ' is-archived' : ''}`} key={item.id}>
       <div className="dish-copy"><h3>{item.name}</h3><p>{item.categoryName} · {item.stationName} · {item.prepMinutes} min</p><p>{item.archived ? 'Archived' : item.available ? 'Available' : 'Unavailable'}</p></div>
       {!item.archived && <><div className="dish-details-edit"><label>Dish name<input value={details.name} onChange={event => updateDetails({ name: event.target.value })} maxLength={100} /></label><label>Description<textarea value={details.description} onChange={event => updateDetails({ description: event.target.value })} maxLength={400} rows={2} /></label><label>Allergens, separated by commas<input value={details.allergens} onChange={event => updateDetails({ allergens: event.target.value })} placeholder="Dairy, nuts" /></label><div className="dish-details-fields"><label>Spice<select value={details.spice} onChange={event => updateDetails({ spice: event.target.value })}><option value="">Not specified</option><option value="Mild">Mild</option><option value="Medium">Medium</option><option value="Hot">Hot</option></select></label><label>Half price (optional)<input type="number" min={1 / (10 ** management.currency.decimals)} step={1 / (10 ** management.currency.decimals)} value={details.halfPrice} onChange={event => updateDetails({ halfPrice: event.target.value })} /></label><label>Category<select value={details.categoryId} onChange={event => updateDetails({ categoryId: event.target.value })}>{management.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div><button type="button" className="quiet-button" onClick={() => saveDetails(item, details)}>Save details</button></div><div className="dish-edit"><label className="sr-only" htmlFor={fieldId}>Price for {item.name}</label><input id={fieldId} data-testid="menu-price" type="number" min={1 / (10 ** management.currency.decimals)} step={1 / (10 ** management.currency.decimals)} value={prices[item.id] ?? String(item.price / (10 ** management.currency.decimals))} onChange={event => setPrices(current => ({ ...current, [item.id]: event.target.value }))} /><span>{formatMoney(item.price, management.currency)}</span><button type="button" onClick={() => savePrice(item)}>Save price</button><button type="button" className="quiet-button" onClick={() => setAvailability(item.id, !item.available)}>{item.available ? 'Mark unavailable' : 'Mark available'}</button><button type="button" className="quiet-button" onClick={() => archiveDish(item.id)}>Archive</button></div></>}
     </article>
   })}</div></section>
   <section className="owner-section" aria-labelledby="add-title"><h2 id="add-title">Add a dish</h2><form className="add-dish-form" onSubmit={submitNewDish}>
     <label>Dish name<input data-testid="new-dish-name" value={newDish.name} required onChange={event => setNewDish(current => ({ ...current, name: event.target.value }))} /></label>
     <label>Price<input data-testid="new-dish-price" type="number" min={1 / (10 ** management.currency.decimals)} step={1 / (10 ** management.currency.decimals)} value={newDish.price} required onChange={event => setNewDish(current => ({ ...current, price: event.target.value }))} /></label>
     <label>Half price (optional)<input data-testid="new-dish-half-price" type="number" min={1 / (10 ** management.currency.decimals)} step={1 / (10 ** management.currency.decimals)} value={newDish.halfPrice} onChange={event => setNewDish(current => ({ ...current, halfPrice: event.target.value }))} /></label>
     <label>Category<select data-testid="new-dish-category" value={newDish.categoryId} onChange={event => setNewDish(current => ({ ...current, categoryId: event.target.value }))}>{management.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
     <label>Station<select data-testid="new-dish-station" value={newDish.stationId} onChange={event => setNewDish(current => ({ ...current, stationId: event.target.value }))}>{management.stations.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}</select></label>
     <label>Prep minutes<input data-testid="new-dish-prep" type="number" min="1" step="1" value={newDish.prepMinutes} required onChange={event => setNewDish(current => ({ ...current, prepMinutes: event.target.value }))} /></label><button type="submit">Add dish</button>
   </form><p className="form-status" role="status">{status}</p></section>
   <section className="owner-section kitchen-preview" aria-labelledby="kitchen-title"><h2 id="kitchen-title">Kitchen screen</h2><div className="station-columns">{management.columns.map(column => <section className="station-column" key={column.name}><h3>{column.name}</h3>{column.tickets.map(ticket => <p key={ticket.key}>{ticket.label}</p>)}</section>)}</div></section>
 </main>
}
