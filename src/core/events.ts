export type StationId = string
export type TableId = string
export type Role = 'Guest' | 'Admin' | 'Manager' | 'Waiter' | 'Cook'
export type EventBase = { id: string; ts: number; actorId: string }

export type EditableMenuItem = {
  id: string
  name: string
  price: number
  categoryId: string
  stationId: StationId
  prepMinutes: number
  description?: string
  allergens?: string[]
  spice?: 'Mild' | 'Medium' | 'Hot'
  halfPrice?: number
  image?: string
}
export type MenuItem = EditableMenuItem & { available: boolean; archived: boolean; image?: string }
export type Table = { id: TableId; name: string; archived: boolean; qrRef?: string; tableNumber?: number }
export type Station = { id: StationId; name: string; archived: boolean }
export type Category = { id: string; name: string; archived: boolean }
export type QuizQuestion = { id: string; question: string; choices: string[]; answerIndex: number }
export type StaffAccount = { id: string; username: string; name: string; email: string; password: string; role: Role; tenantId: string; tableIds: TableId[]; stationIds: StationId[]; active: boolean }
export type Diner = { id: string; name: string }
export type PaymentMethod = string
export type RestaurantSettings = {
  currency: { code: string; locale: string; decimals: number }
  taxPercent: number
  serviceChargePercent: number
  tipOptions: number[]
  paymentMethods: string[]
  categories: { id: string; name: string }[]
  restaurantName: string
  orderNumberStart: number
  demo: { speed: 1 | 12; ambientEnabled: boolean; autopilot: boolean }
  kitchen: { warnMin: number; lateMin: number }
  rewards: { enabled: boolean; earnEvery: number; threshold: number; rewardName: string; startBalance: number }
  wifi: { name: string; password: string }
  quizContent: QuizQuestion[]
}
export type SeedData = {
  tenantId: string
  menu: EditableMenuItem[]
  tables: Omit<Table, 'archived'>[]
  stations: Omit<Station, 'archived'>[]
  categories: Omit<Category, 'archived'>[]
  settings: RestaurantSettings
  staff: Omit<StaffAccount, 'active'>[]
}

export type OrderLineSnapshot = {
  id: string
  itemId: string
  name: string
  quantity: number
  price: number
  stationId: StationId
  prepMinutes: number
  half: boolean
  status: 'active' | 'cancelled' | 'voided'
  voidReason?: string
  instructions?: string
}
export type Payment = { dinerId: string; amount: number; method: PaymentMethod; status: 'paid' | 'cash-pending'; actorId: string; ts: number }

export type DomainEvent =
  | (EventBase & { type: 'SESSION_STARTED'; tableId: TableId; visitId: string })
  | (EventBase & { type: 'ORDER_PLACED'; tableId: TableId; visitId: string; orderId: string; roundId: string; items: OrderLineSnapshot[] })
  | (EventBase & { type: 'ORDER_ITEM_CANCELLED'; orderId: string; itemId: string })
  | (EventBase & { type: 'SENT_TO_KITCHEN'; orderId: string })
  | (EventBase & { type: 'TICKET_DONE'; ticketId: string })
  | (EventBase & { type: 'ORDER_ITEM_VOIDED'; orderId: string; itemId: string; reason: string })
  | (EventBase & { type: 'SERVED'; orderId: string })
  | (EventBase & { type: 'ROUND_ADDED'; visitId: string; roundId: string })
  | (EventBase & { type: 'HELP_CALLED'; tableId: TableId; kind: 'call' | 'water' | 'napkins' | 'bill' })
  | (EventBase & { type: 'WAITER_ON_WAY'; tableId: TableId; staffId: string })
  | (EventBase & { type: 'WAITER_AT_TABLE'; tableId: TableId; staffId: string })
  | (EventBase & { type: 'MEAL_FINISHED'; visitId: string; staffId: string })
  | (EventBase & { type: 'TABLE_CLEARED'; tableId: TableId; visitId: string })
  | (EventBase & { type: 'DINERS_SET'; visitId: string; diners: Diner[] })
  | (EventBase & { type: 'SPLIT_SET'; visitId: string; shares: { dinerId: string; weight: number }[] })
  | (EventBase & { type: 'TIP_SET'; visitId: string; percent: number })
  | (EventBase & { type: 'SHARE_PAID'; visitId: string; dinerId: string; amount: number; method: PaymentMethod })
  | (EventBase & { type: 'SHARE_CASH_REQUESTED'; visitId: string; dinerId: string; amount: number })
  | (EventBase & { type: 'CASH_CONFIRMED'; visitId: string; dinerId: string; staffId: string })
  | (EventBase & { type: 'RECEIPT_EMAIL_SET'; visitId: string; email: string })
  | (EventBase & { type: 'RATED'; visitId: string; stars: number })
  | (EventBase & { type: 'MENU_ITEM_SAVED'; item: EditableMenuItem })
  | (EventBase & { type: 'MENU_ITEM_REMOVED'; itemId: string })
  | (EventBase & { type: 'ITEM_AVAILABILITY_SET'; itemId: string; available: boolean })
  | (EventBase & { type: 'TABLE_SAVED'; table: { id: TableId; name: string; qrRef?: string; tableNumber?: number } })
  | (EventBase & { type: 'TABLE_REMOVED'; tableId: TableId })
  | (EventBase & { type: 'STATION_SAVED'; station: { id: StationId; name: string } })
  | (EventBase & { type: 'STATION_REMOVED'; stationId: StationId })
  | (EventBase & { type: 'SETTINGS_SAVED'; settings: RestaurantSettings })
  | (EventBase & { type: 'RESTAURANT_RENAMED'; name: string })
  | (EventBase & { type: 'STAFF_SAVED'; staff: Omit<StaffAccount, 'active'> })
  | (EventBase & { type: 'STAFF_REMOVED'; staffId: string })
  | (EventBase & { type: 'RESET' })
