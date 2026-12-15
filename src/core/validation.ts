import type { EditableMenuItem, RestaurantSettings, Role, StaffAccount } from './events'

export function validateMenuItem(item: EditableMenuItem, stationIds: string[], categoryIds: string[]): string[] {
  const errors: string[] = []
  if (!item.id.trim()) errors.push('Item id is required.')
  if (!item.name.trim()) errors.push('Name is required.')
  if (!Number.isSafeInteger(item.price) || item.price <= 0) errors.push('Price must be a positive integer amount in minor units.')
  if (!categoryIds.includes(item.categoryId)) errors.push('Choose a configured category.')
  if (!stationIds.includes(item.stationId)) errors.push('Choose an active kitchen station.')
  if (!Number.isInteger(item.prepMinutes) || item.prepMinutes <= 0) errors.push('Prep minutes must be a positive integer.')
  if (item.halfPrice !== undefined && (!Number.isSafeInteger(item.halfPrice) || item.halfPrice <= 0 || item.halfPrice >= item.price)) errors.push('Half price must be positive and below the full price.')
  if (item.allergens?.some(allergen => !allergen.trim())) errors.push('Allergen labels cannot be blank.')
  return errors
}

export function validateSettings(settings: RestaurantSettings): string[] {
  const errors: string[] = []
  if (!settings.restaurantName.trim()) errors.push('Restaurant name is required.')
  if (!/^[A-Z]{3}$/.test(settings.currency.code)) errors.push('Currency must be an ISO 4217 code.')
  if (!Number.isInteger(settings.currency.decimals) || settings.currency.decimals < 0 || settings.currency.decimals > 4) errors.push('Currency decimals must be an integer from zero to four.')
  try { Intl.getCanonicalLocales(settings.currency.locale) } catch { errors.push('Currency locale is invalid.') }
  try { new Intl.NumberFormat(settings.currency.locale, { style: 'currency', currency: settings.currency.code, minimumFractionDigits: settings.currency.decimals, maximumFractionDigits: settings.currency.decimals }) } catch { errors.push('Currency and locale combination is unsupported.') }
  if (!validPercent(settings.taxPercent) || !validPercent(settings.serviceChargePercent)) errors.push('Tax and service charge percentages must be between zero and one hundred.')
  if (!Array.isArray(settings.tipOptions) || settings.tipOptions.some(value => !validPercent(value))) errors.push('Tip options must be percentages from zero to one hundred.')
  if (new Set(settings.tipOptions).size !== settings.tipOptions.length) errors.push('Tip options must be unique.')
  if (!settings.paymentMethods.length || settings.paymentMethods.some(value => !value.trim())) errors.push('At least one payment method is required.')
  if (!settings.categories.length || settings.categories.some(value => !value.id.trim() || !value.name.trim())) errors.push('At least one named category is required.')
  if (!Number.isSafeInteger(settings.orderNumberStart) || settings.orderNumberStart < 1) errors.push('Order number start must be a positive integer.')
  if (settings.demo.speed !== 1 && settings.demo.speed !== 12) errors.push('Demo speed must be one or twelve times.')
  if (!Number.isFinite(settings.kitchen.warnMin) || !Number.isFinite(settings.kitchen.lateMin) || settings.kitchen.warnMin < 0 || settings.kitchen.lateMin <= settings.kitchen.warnMin) errors.push('Kitchen warning and late thresholds are invalid.')
  if (!Number.isInteger(settings.rewards.earnEvery) || settings.rewards.earnEvery <= 0 || !Number.isInteger(settings.rewards.threshold) || settings.rewards.threshold <= 0 || !settings.rewards.rewardName.trim() || !Number.isInteger(settings.rewards.startBalance) || settings.rewards.startBalance < 0) errors.push('Rewards settings are invalid.')
  if (settings.quizContent.some(question => !question.question.trim() || question.choices.length < 2 || question.answerIndex < 0 || question.answerIndex >= question.choices.length)) errors.push('Quiz questions need a prompt and valid answer.')
  return errors
}

function validPercent(value: number): boolean { return Number.isFinite(value) && value >= 0 && value <= 100 }

export function validateStaff(account: Omit<StaffAccount, 'active'>): string[] {
  const errors: string[] = []
  if (!account.id.trim() || !account.name.trim() || !account.username.trim() || !account.tenantId.trim()) errors.push('Staff account details are required.')
  if (!Array.isArray(account.tableIds) || !Array.isArray(account.stationIds)) errors.push('Staff assignments must be lists.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email)) errors.push('Enter a valid email address.')
  if (!account.password) errors.push('Password is required for the simulated login.')
  const roles: Role[] = ['Admin', 'Manager', 'Waiter', 'Cook']
  if (!roles.includes(account.role)) errors.push('Choose a valid staff role.')
  if (account.role === 'Cook' && account.stationIds.length === 0) errors.push('Choose at least one kitchen station for a Cook.')
  return errors
}
