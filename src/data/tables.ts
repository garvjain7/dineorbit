import type { SeedData } from '../core/events'

export const seedTables: SeedData['tables'] = Array.from({ length: 6 }, (_, index) => ({ id: `table-${index + 1}`, name: `T${index + 1}`, qrRef: `seat-${index + 1}-guest` }))
