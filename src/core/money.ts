import type { OrderLineSnapshot, RestaurantSettings } from './events'

export type CurrencySettings = RestaurantSettings['currency']
export type BillAmounts = { subtotal: number; serviceCharge: number; tax: number; total: number }

export const subtotal = (items: OrderLineSnapshot[]): number => items.filter(item => item.status === 'active').reduce((sum, item) => sum + item.price * item.quantity, 0)
export function splitAmount(total: number, ways: number): number[] {
  if (!Number.isInteger(ways) || ways < 1) throw new RangeError('Split ways must be a positive integer')
  const share = Math.floor(total / ways)
  return Array.from({ length: ways }, (_, index) => share + (index === 0 ? total - share * ways : 0))
}
export const tipAmount = (amount: number, percent: number): number => Math.round(amount * percent / 100)
export const percentageAmount = (amount: number, percent: number): number => Math.round(amount * percent / 100)
export function calculateBill(items: OrderLineSnapshot[], settings: RestaurantSettings): BillAmounts {
  const base = subtotal(items)
  const serviceCharge = percentageAmount(base, settings.serviceChargePercent)
  const tax = percentageAmount(base + serviceCharge, settings.taxPercent)
  return { subtotal: base, serviceCharge, tax, total: base + serviceCharge + tax }
}
export function formatMoney(minorUnits: number, currency: CurrencySettings): string {
  const major = minorUnits / (10 ** currency.decimals)
  return new Intl.NumberFormat(currency.locale, { style: 'currency', currency: currency.code, minimumFractionDigits: currency.decimals, maximumFractionDigits: currency.decimals }).format(major)
}
export function parseMajorAmount(value: string | number, currency: CurrencySettings): number | undefined {
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return undefined
  const scale = 10 ** currency.decimals
  const scaled = amount * scale
  if (Math.abs(scaled - Math.round(scaled)) > 1e-7) return undefined
  return Math.round(scaled)
}
export const majorUnits = (minorUnits: number, currency: CurrencySettings): number => minorUnits / (10 ** currency.decimals)
