import type { EditableMenuItem, SeedData } from '../core/events'

export const seedMenu: SeedData['menu'] = [
  { id: 'paneer-makhani', name: 'Paneer Makhani', description: 'Charred paneer in a slow-cooked tomato gravy', price: 320, categoryId: 'mains', stationId: 'curry', prepMinutes: 14, allergens: ['Dairy', 'Nuts'], spice: 'Medium', halfPrice: 180, image: '/dishes/paneer-makhani.svg' },
  { id: 'dal-makhani', name: 'Dal Makhani', description: 'Black lentils simmered overnight', price: 240, categoryId: 'mains', stationId: 'curry', prepMinutes: 8, allergens: ['Dairy'], spice: 'Mild', halfPrice: 140, image: '/dishes/dal-makhani.svg' },
  { id: 'garlic-naan', name: 'Garlic Naan', description: 'Tandoor baked with garlic and herbs', price: 90, categoryId: 'breads', stationId: 'tandoor', prepMinutes: 5, allergens: ['Gluten', 'Dairy'], halfPrice: 50, image: '/dishes/garlic-naan.svg' },
  { id: 'mango-lassi', name: 'Mango Lassi', description: 'Chilled yogurt with ripe mango', price: 100, categoryId: 'drinks', stationId: 'drinks', prepMinutes: 2, allergens: ['Dairy'], image: '/dishes/mango-lassi.svg' },
  { id: 'gulab-jamun', name: 'Gulab Jamun', description: 'Warm milk dumplings with cardamom syrup', price: 80, categoryId: 'desserts', stationId: 'curry', prepMinutes: 3, allergens: ['Dairy', 'Gluten'], halfPrice: 45, image: '/dishes/gulab-jamun.svg' },
]

export const menu = seedMenu
export type SeedMenuItem = EditableMenuItem
