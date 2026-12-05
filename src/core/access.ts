import type { AppState } from './reducer'
import type { Role, StaffAccount } from './events'
import { roleCan } from './selectors'
import { validateStaff } from './validation'

export type Capability = 'guest-order' | 'menu-edit' | 'table-edit' | 'settings-edit' | 'staff-edit' | 'manual-order' | 'cancel-before-send' | 'void-after-send' | 'answer-help' | 'mark-served' | 'confirm-cash' | 'ticket-done' | 'mark-unavailable' | 'meal-finished' | 'clear-table'
const capabilities: Record<Role, Capability[]> = {
  Guest: ['guest-order'],
  Admin: ['guest-order', 'menu-edit', 'table-edit', 'settings-edit', 'staff-edit', 'manual-order', 'cancel-before-send', 'void-after-send', 'answer-help', 'mark-served', 'confirm-cash', 'ticket-done', 'mark-unavailable', 'meal-finished', 'clear-table'],
  Manager: ['menu-edit', 'table-edit', 'void-after-send'],
  Waiter: ['manual-order', 'cancel-before-send', 'void-after-send', 'answer-help', 'mark-served', 'confirm-cash', 'meal-finished', 'clear-table'],
  Cook: ['ticket-done', 'mark-unavailable'],
}

export const can = (role: Role, capability: Capability): boolean => capabilities[role].includes(capability)
export const canAccessPath = roleCan
export function authenticate(state: AppState, email: string, password: string): StaffAccount | undefined {
  const loginId = email.trim().toLocaleLowerCase()
  return Object.values(state.staff).find(account => account.active && account.tenantId === state.tenantId && account.username.toLocaleLowerCase() === loginId && account.password === password)
}
export function validateStaffSave(state: AppState, staff: Omit<StaffAccount, 'active'>): string[] {
  const errors = validateStaff(staff)
  const current = state.staff[staff.id]
  if (staff.tenantId !== state.tenantId) errors.push('Staff accounts must belong to this restaurant.')
  if (Object.values(state.staff).some(account => account.id !== staff.id && account.tenantId === state.tenantId && account.active && account.username.toLocaleLowerCase() === staff.username.toLocaleLowerCase())) errors.push('User ID must be unique within this restaurant.')
  if (current?.active && current.role === 'Admin' && staff.role !== 'Admin' && isLastActiveAdmin(state, staff.id)) errors.push('The last active Admin cannot be demoted.')
  return errors
}
export function isLastActiveAdmin(state: AppState, staffId: string): boolean {
  const account = state.staff[staffId]
  return Boolean(account?.active && account.role === 'Admin' && Object.values(state.staff).filter(item => item.active && item.role === 'Admin').length <= 1)
}

const SESSION_KEY = 'dineorbit:session:v1'
export function getSessionAccountId(storage?: Storage): string | undefined {
  try { return (storage ?? globalThis.sessionStorage).getItem(SESSION_KEY) ?? undefined } catch { return undefined }
}
export function setSessionAccountId(accountId: string | undefined, storage?: Storage): void {
  try { const target = storage ?? globalThis.sessionStorage; if (accountId) target.setItem(SESSION_KEY, accountId); else target.removeItem(SESSION_KEY) } catch { /* Session stays in memory when storage is unavailable. */ }
}
