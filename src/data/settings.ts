import type { RestaurantSettings } from '../core/events'
import { quizContent } from './quiz'

export const seedSettings: RestaurantSettings = {
  currency: { code: 'INR', locale: 'en-IN', decimals: 0 },
  taxPercent: 0,
  serviceChargePercent: 0,
  tipOptions: [5, 10, 15],
  paymentMethods: ['Cash', 'Bank transfer', 'Card', 'Apple Pay', 'Google Pay'],
  categories: [
    { id: 'starters', name: 'Starters' }, { id: 'mains', name: 'Mains' }, { id: 'breads', name: 'Breads' }, { id: 'drinks', name: 'Drinks' }, { id: 'desserts', name: 'Desserts' },
  ],
  restaurantName: 'Saffron Table',
  orderNumberStart: 214,
  demo: { speed: 12, ambientEnabled: true, autopilot: true },
  kitchen: { warnMin: 3, lateMin: 8 },
  rewards: { enabled: true, earnEvery: 50, threshold: 200, rewardName: 'Free Mango Lassi', startBalance: 140 },
  wifi: { name: 'Saffron_Guest', password: 'MangoTable4826' },
  quizContent,
}
