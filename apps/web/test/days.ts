import type { Day, DayProduct, DayStages, StageInfo, WorkDay } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'

export const TODAY = '2026-03-10'
const stage = (status: StageInfo['status'], filled = status === 'started' || status === 'done' ? 1 : 0): StageInfo =>
  ({ status, filled, marked_at: status === 'done' || status === 'none' ? '2026-03-10T07:20:00.000Z' : null, marked_by: status === 'done' || status === 'none' ? 'Budi Santoso' : null })
/** Статусы этапов дня. Не названные — пустые. */
export const stages = (change: Partial<Record<keyof DayStages, StageInfo['status']>> = {}): DayStages =>
  ({ roll: stage(change.roll ?? 'empty'), sablon: stage(change.sablon ?? 'empty'), lem: stage(change.lem ?? 'empty'), raw: stage(change.raw ?? 'empty'), goods: stage(change.goods ?? 'empty') })
export const listed = (date: string, status: WorkDay['status'], updated_by: string | null = 'Budi Santoso'): WorkDay =>
  ({ date, status, filled: { lem: status === 'empty' ? 0 : 3, jenis: status === 'full' ? 2 : 0, roll: status === 'full' ? 1 : 0 }, stages: stages(), updated_at: '2026-03-10T07:20:00.000Z', updated_by })

let next = 1
export const usual = { in_max: '0', in_count: 0, out_max: '0', out_count: 0, entries: 0, in_filled: 0, out_filled: 0 }
export const item = (name: string, change: Partial<DayProduct> = {}): DayProduct => ({
  id: `00000000-0000-4000-9000-${String(next++).padStart(12, '0')}`, kind: 'raw', line: null, name, unit: 'kg', kg_per_pack: null, size_code: null,
  size_mark: null, is_pp_pack: false, status: 'active', opening: '0', count: null, entry: null, usual, ...change,
})
export const size = (name: string, change: Partial<DayProduct> = {}) =>
  item(name, { kind: 'lem', size_code: '103', size_mark: name.endsWith(' L') ? 'L' : null, ...change })
export const entry = (change: Partial<NonNullable<DayProduct['entry']>> = {}) =>
  ({ in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false, version: 1, ...change })
export const day = (products: DayProduct[], change: Partial<Day> = {}): Day =>
  ({ date: TODAY, today: TODAY, updated_at: null, updated_by: null, stages: stages(), inks: { ink_kg: '0', thinner_l: '0' }, products, ...change })

export async function type(field: HTMLInputElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
