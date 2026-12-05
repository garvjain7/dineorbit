import type { SeedData } from '../core/events'

export const seedStaff: SeedData['staff'] = [
  { id: 'staff-admin', username: 'admin', name: 'Demo Admin', email: 'admin@dineorbit.demo', password: 'admin-demo', role: 'Admin', tenantId: 'restaurant-demo', tableIds: [], stationIds: [] },
  { id: 'staff-manager', username: 'manager', name: 'Demo Manager', email: 'manager@dineorbit.demo', password: 'manager-demo', role: 'Manager', tenantId: 'restaurant-demo', tableIds: [], stationIds: [] },
  { id: 'staff-waiter-north', username: 'waiter.north', name: 'Demo Waiter 1', email: 'waiter.north@dineorbit.demo', password: 'north-demo', role: 'Waiter', tenantId: 'restaurant-demo', tableIds: [], stationIds: [] },
  { id: 'staff-waiter-south', username: 'waiter.south', name: 'Demo Waiter 2', email: 'waiter.south@dineorbit.demo', password: 'south-demo', role: 'Waiter', tenantId: 'restaurant-demo', tableIds: [], stationIds: [] },
  { id: 'staff-cook-hot', username: 'cook.hot', name: 'Cook Hot Line', email: 'cook.hot@dineorbit.demo', password: 'hot-demo', role: 'Cook', tenantId: 'restaurant-demo', tableIds: [], stationIds: ['tandoor', 'curry'] },
  { id: 'staff-cook-drinks', username: 'cook.drinks', name: 'Cook Drinks', email: 'cook.drinks@dineorbit.demo', password: 'drinks-demo', role: 'Cook', tenantId: 'restaurant-demo', tableIds: [], stationIds: ['drinks'] },
]
