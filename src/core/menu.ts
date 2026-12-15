import type { EditableMenuItem, MenuItem, OrderLineSnapshot, TableId } from './events'
import type { AppState } from './reducer'
import { validateMenuItem } from './validation'

export type CartLine = { itemId: string; quantity: number; half?: boolean; instructions?: string }
export type ResolvedCartLine = { item: MenuItem; quantity: number; half: boolean; unitPrice: number; total: number }
export type CartResult = { lines: ResolvedCartLine[]; subtotal: number; blocked: { itemId: string; reason: string }[]; canPlace: boolean }

export function validateItem(item: EditableMenuItem, state: AppState): string[] {
  const stationIds = Object.values(state.stations).filter(station => !station.archived).map(station => station.id)
  const categoryIds = state.settings.categories.filter(category => !state.categories[category.id]?.archived).map(category => category.id)
  return validateMenuItem(item, stationIds, categoryIds)
}

export function selectGuestMenu(state: AppState): MenuItem[] {
  return Object.values(state.menu).filter(item => !item.archived).sort((a, b) => a.categoryId.localeCompare(b.categoryId) || a.name.localeCompare(b.name))
}
export const selectOwnerMenu = (state: AppState): MenuItem[] => Object.values(state.menu).sort((a, b) => a.name.localeCompare(b.name))
export function selectDishSheet(state: AppState, id: string | undefined): MenuItem | undefined {
  const item = id ? state.menu[id] : undefined
  if (!item || item.archived || !item.available || state.stations[item.stationId]?.archived) return undefined
  return item
}

export function selectCart(state: AppState, cart: CartLine[]): CartResult {
  const lines: ResolvedCartLine[] = []
  const blocked: CartResult['blocked'] = []
  for (const line of cart) {
    const item = state.menu[line.itemId]
    if (!item || item.archived) { blocked.push({ itemId: line.itemId, reason: 'This item is no longer on the menu.' }); continue }
    if (!item.available) { blocked.push({ itemId: line.itemId, reason: 'This item is currently unavailable.' }); continue }
    if (state.stations[item.stationId]?.archived || !state.stations[item.stationId]) { blocked.push({ itemId: line.itemId, reason: 'Its kitchen station is unavailable.' }); continue }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) { blocked.push({ itemId: line.itemId, reason: 'Quantity must be a positive integer.' }); continue }
    const unitPrice = line.half ? item.halfPrice : item.price
    if (!Number.isSafeInteger(unitPrice) || (unitPrice ?? 0) <= 0) { blocked.push({ itemId: line.itemId, reason: 'The selected size is unavailable.' }); continue }
    lines.push({ item, quantity: line.quantity, half: Boolean(line.half), unitPrice: unitPrice!, total: unitPrice! * line.quantity })
  }
  return { lines, subtotal: lines.reduce((sum, line) => sum + line.total, 0), blocked, canPlace: cart.length > 0 && lines.length === cart.length && blocked.length === 0 }
}

export function snapshotOrderLines(result: CartResult, idPrefix: string, cart?: CartLine[]): OrderLineSnapshot[] {
  if (!result.canPlace) throw new Error('The cart contains unavailable or invalid items.')
  return result.lines.map((line, index) => ({ id: `${idPrefix}:${index}`, itemId: line.item.id, name: line.item.name, quantity: line.quantity, price: line.unitPrice, stationId: line.item.stationId, prepMinutes: line.item.prepMinutes, half: line.half, ...(cart?.find(entry => entry.itemId === line.item.id && Boolean(entry.half) === line.half)?.instructions?.trim() ? { instructions: cart.find(entry => entry.itemId === line.item.id && Boolean(entry.half) === line.half)!.instructions!.trim() } : {}), status: 'active' }))
}

export function canOpenGuestTable(state: AppState, tableId: TableId): boolean {
  return Boolean(state.tables[tableId] && !state.tables[tableId]?.archived)
}
