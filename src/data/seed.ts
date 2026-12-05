import type { SeedData } from '../core/events'
import { seedMenu } from './menu'
import { seedTables } from './tables'
import { seedStations } from './stations'
import { seedCategories } from './categories'
import { seedSettings } from './settings'
import { seedStaff } from './staff'

export const seedData: SeedData = { tenantId: 'restaurant-demo', menu: seedMenu, tables: seedTables, stations: seedStations, categories: seedCategories, settings: seedSettings, staff: seedStaff }
