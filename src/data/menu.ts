import type { EditableMenuItem, SeedData } from '../core/events'

export const seedMenu: SeedData['menu'] = [
  { id: 'paneer-makhani', name: 'Paneer Makhani', description: 'Charred paneer in a slow-cooked tomato gravy', price: 320, categoryId: 'mains', stationId: 'curry', prepMinutes: 14, allergens: ['Dairy', 'Nuts'], spice: 'Medium' },
  { id: 'dal-makhani', name: 'Dal Makhani', description: 'Black lentils simmered overnight', price: 240, categoryId: 'mains', stationId: 'curry', prepMinutes: 8 },
  { id: 'garlic-naan', name: 'Garlic Naan', description: 'Tandoor baked with garlic and herbs', price: 90, categoryId: 'breads', stationId: 'tandoor', prepMinutes: 5 },
  { id: 'mango-lassi', name: 'Mango Lassi', description: 'Chilled yogurt with ripe mango', price: 100, categoryId: 'drinks', stationId: 'drinks', prepMinutes: 2 },
  { id: 'gulab-jamun', name: 'Gulab Jamun', description: 'Warm milk dumplings with cardamom syrup', price: 80, categoryId: 'desserts', stationId: 'curry', prepMinutes: 3 },
]

export const menu = seedMenu
export type SeedMenuItem = EditableMenuItem
