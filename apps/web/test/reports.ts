import type { DayReport, TotalsReport } from '@plastic/contracts'
import { TODAY } from './days.ts'

let next = 1
type Dated = TotalsReport['products'][number]
export const product = (name: string, change: Partial<Dated> = {}): Dated => ({
  id: `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`, kind: 'raw', line: null, name, unit: 'kg', kg_per_pack: null, size_code: null, status: 'active', last_in: null, last_out: null, last_date: null, ...change,
})
type Row = DayReport['products'][number]
export const row = (name: string, change: Partial<Row> = {}): Row => ({
  ...product(name), opening: '0', in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, expected: '0', count: null, closing: '0', ...change,
})
export const dayReport = (products: Row[], change: Partial<DayReport> = {}): DayReport =>
  ({ date: TODAY, today: TODAY, updated_at: null, updated_by: null, products, processing: [], ...change })

const flow = { produced: '0', sold: '0', closing: '0' }
const table = { items: [], kg: '0' }
export const totals = (change: Partial<TotalsReport> = {}): TotalsReport => ({
  from: '2026-03-01', to: TODAY, today: TODAY, products: [], reasons: [], processing: [], size_codes: [], all_size_codes: [], counts: [],
  roll: { produced: '0', used: '0', out_other: '0', closing: '0', codes: [], items: [] },
  lem: { produced: '0', sold: '0', to_pp_pack: '0', longsong_pp: '0', out_other: '0', closing: '0' },
  charts: { step: 'day', parts: [], weekly: null, stock: [], summary: { finished: flow, lem: flow, loss: { kg: '0', percent: null } } }, ...change,
  tables: { production: table, usage: table, purchase: table, sales: table, waste_shipped: table, returned: table, out_other: table, ...change.tables },
})
