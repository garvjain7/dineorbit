import type { SeedData } from '../core/events'

export const seedStaff: SeedData['staff'] = [
  { id: 'seed-admin', name: 'Demo Admin', email: 'admin@dineorbit.demo', password: 'admin-demo', role: 'Admin' },
  { id: 'seed-manager', name: 'Demo Manager', email: 'manager@dineorbit.demo', password: 'manager-demo', role: 'Manager' },
  { id: 'seed-waiter', name: 'Demo Waiter', email: 'waiter@dineorbit.demo', password: 'waiter-demo', role: 'Waiter' },
  { id: 'seed-cook', name: 'Demo Cook', email: 'cook@dineorbit.demo', password: 'cook-demo', role: 'Cook' },
]
