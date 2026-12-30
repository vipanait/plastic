import {
  checkAmounts, checkDayOpen, checkInks, type DayAmounts, emptyAmounts, findWarnings, firstShortage, type Inks, keepsBalance, noInks, ProductionError, type Role, sameAmounts, sameInks,
  sumOfSizesL,
} from '@plastic/domain'
import type { DayChange, DayProduct } from './day-ports.ts'
import { type DayIssue, DayRejected } from './day-rejected.ts'
import { type DayDto, readDay } from './get-day.ts'
import { isLimited } from './list-days.ts'
import type { ProductionUnitOfWork } from './ports.ts'

export interface SaveDayInput {
  /** Только изменённые позиции. Версия 0 — записи человека ещё не было. */
  entries: { productId: string; version: number; amounts: DayAmounts }[]
  /** Предупреждения, которые человек уже подтвердил. */
  confirmed: Omit<DayIssue, 'date'>[]
  /** before — что человек видел до правки. */
  inks?: { before: Inks; after: Inks } | undefined
}

export const saveDay =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (member: { id: string; role: Role }, date: string, input: SaveDayInput): Promise<DayDto> => {
    const now = today()
    checkDayOpen(date, now, isLimited(member.role))
    return uow.run(async ({ days, audit }) => {
      const lines = await days.lock(date, input.entries.map((entry) => entry.productId))
      const changes = findChanges(lines, input, await days.sizesL(date))
      // lock всегда занимает PP PACK, поэтому два сохранения дня сюда вместе не попадут.
      const savedInks = (await days.info(date))?.inks ?? noInks
      const inks = findInks(savedInks, input.inks)
      if (changes.length > 0 || inks) {
        const confirmed = confirmIssues(date, changes, input.confirmed, isLimited(member.role))
        const dayId = await days.save(date, member.id, changes, inks)
        await audit.record({
          actor: { kind: 'member', id: member.id }, action: 'day.saved', entity: 'work_day', entityId: dayId,
          before: { work_date: date, entries: changes.map((change) => toAudit(change, change.before)), ...(inks ? { inks: inksToAudit(savedInks) } : {}) },
          after: {
            work_date: date, entries: changes.map((change) => toAudit(change, change.after)), ...(inks ? { inks: inksToAudit(inks) } : {}),
            confirmed: confirmed.map(({ productId, code, column }) => ({ product_id: productId, code, ...(column ? { column } : {}) })),
          },
        })
      }
      return readDay(days, date, now)
    })
  }

/** Приход PP PACK считает система, пока человек не изменил его сам. */
const current = ({ product, entry }: DayProduct): DayAmounts => entry ?? { ...emptyAmounts, inIsAuto: product.state.isPpPack }

function findChanges(lines: DayProduct[], input: SaveDayInput, saved: { productId: string; in: string }[]): DayChange[] {
  const byId = new Map(lines.map((line) => [line.product.state.id, line]))
  const sizes = new Map(saved.map((size) => [size.productId, size.in]))
  for (const { productId, amounts } of input.entries) {
    if (byId.get(productId)?.product.state.size?.mark === 'L') sizes.set(productId, amounts.in)
  }

  const missing: DayIssue[] = []
  const invalid: DayIssue[] = []
  const outdated: DayIssue[] = []
  const hidden: DayIssue[] = []
  const changes: DayChange[] = []
  const add = (line: DayProduct, wanted: DayAmounts, version: number | null) => {
    const { id: productId, isPpPack, status, kind } = line.product.state
    const before = current(line)
    const inIsAuto = wanted.inIsAuto && isPpPack
    let after: DayAmounts
    try {
      const income = inIsAuto ? sumOfSizesL([...sizes.values()].map((value) => ({ mark: 'L', in: value }))) : wanted.in
      after = checkAmounts({ ...wanted, inIsAuto, in: income })
      // На печать отдают только рулоны (PRD-15).
      if (after.outReason === 'sablon' && kind !== 'roll') throw new ProductionError('INVALID_PARTS')
    } catch (error) {
      if (!(error instanceof ProductionError)) throw error
      invalid.push({ productId, code: error.code === 'INVALID_QUANTITY' ? 'INVALID_QUANTITY' : 'INVALID_PARTS' })
      return
    }
    // Те же числа уже в базе: ответ на прошлое сохранение мог потеряться.
    if (sameAmounts(before, after)) return
    const savedVersion = line.entry?.version ?? 0
    if (status === 'hidden' && !line.entry) missing.push({ productId, code: 'PRODUCT_NOT_FOUND' })
    else if (version !== null && version !== savedVersion) outdated.push({ productId, code: 'VERSION_CONFLICT' })
    // Скрытой позиции нет в форме следующих дней: появившийся остаток никто бы не заметил.
    else if (status === 'hidden' && !keepsBalance(line.stock, before, after)) hidden.push({ productId, code: 'PRODUCT_HIDDEN' })
    // Расчёт системы версию не меняет: иначе он мешал бы тому, кто вносит расход этой позиции.
    else changes.push({ line, before, after, version: version === null ? savedVersion : savedVersion + 1 })
  }

  const pack = lines.find((line) => line.product.state.isPpPack)
  const packId = pack?.product.state.id
  for (const { productId, version, amounts } of input.entries) {
    const line = byId.get(productId)
    if (!line) missing.push({ productId, code: 'PRODUCT_NOT_FOUND' })
    else if (productId !== packId) add(line, amounts, version)
  }
  // PP PACK последней: её приход складывается из уже проверенных размеров.
  const wantedPack = input.entries.find((entry) => entry.productId === packId)
  if (pack && invalid.length === 0) {
    if (wantedPack) add(pack, wantedPack.amounts, wantedPack.version)
    else if (current(pack).inIsAuto) add(pack, current(pack), null)
  }
  if (missing.length > 0) throw new DayRejected('PRODUCT_NOT_FOUND', missing)
  if (invalid.length > 0) throw new DayRejected(invalid.every((item) => item.code === 'INVALID_QUANTITY') ? 'INVALID_QUANTITY' : 'INVALID_PARTS', invalid)
  if (outdated.length > 0) throw new DayRejected('VERSION_CONFLICT', outdated)
  if (hidden.length > 0) throw new DayRejected('PRODUCT_HIDDEN', hidden)
  return changes
}

/** Возвращает предупреждения, которые относятся к этому сохранению и подтверждены. */
function confirmIssues(date: string, changes: DayChange[], confirmed: SaveDayInput['confirmed'], limited: boolean): DayIssue[] {
  const shortages = changes.flatMap(({ line, before, after }): DayIssue[] => {
    const shortage = firstShortage(date, line.stock, before, after)
    return shortage ? [{ productId: line.product.state.id, code: 'NOT_ENOUGH_STOCK', date: shortage }] : []
  })
  if (limited && shortages.length > 0) throw new DayRejected('NOT_ENOUGH_STOCK', shortages)

  const issues = [
    ...shortages,
    ...changes.flatMap(({ line, before, after }) =>
      findWarnings(line.product.state.kind, after, before, line.usual).map((warning): DayIssue => ({ productId: line.product.state.id, ...warning }))),
  ]
  const open = issues.filter((issue) =>
    !confirmed.some((item) => item.productId === issue.productId && item.code === issue.code && item.column === issue.column))
  if (open.length > 0) throw new DayRejected('CONFIRMATION_REQUIRED', open)
  return issues
}

/** Новые числа краски. Пусто, если менять нечего. */
function findInks(saved: Inks, wanted: SaveDayInput['inks']): Inks | undefined {
  if (!wanted) return undefined
  const after = checkInks(wanted.after)
  if (sameInks(saved, after)) return undefined
  // Позиции у этих чисел нет, поэтому список расхождений пуст: форма перечитает день и сравнит сама.
  if (!sameInks(saved, checkInks(wanted.before))) throw new DayRejected('VERSION_CONFLICT', [])
  return after
}

const inksToAudit = ({ inkKg, thinnerL }: Inks) => ({ ink_kg: inkKg, thinner_l: thinnerL })
const toAudit = ({ line }: DayChange, amounts: DayAmounts) => ({
  product_id: line.product.state.id, in: amounts.in, returned: amounts.returned, out: amounts.out, out_other: amounts.outOther,
  out_reason: amounts.outReason, in_is_auto: amounts.inIsAuto,
})
