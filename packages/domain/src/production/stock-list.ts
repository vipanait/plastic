import { Decimal } from 'decimal.js'
import { type ProductState, sectionOf } from './product.ts'
import { COVER_DAYS, flowGroup, fullDays, stockCover, usedInProduction } from './report-charts.ts'
import { isLow } from './review.ts'
import { sizeCode } from './size.ts'
import { addDays } from './work-date.ts'

/** Сколько дней без прихода и расхода считать долгим сроком. Это граница просмотра, а не норма. */
export const IDLE_DAYS = 60

/** Первые и последние даты позиции не позже среза: ненулевые записи и действующие пересчёты. */
interface Marks { firstEntry: string | null; lastEntry: string | null; firstCount: string | null; lastCount: string | null }

/** Позиция на складе на конец дня. */
export interface StockItem {
  product: ProductState
  /** В единице позиции. */
  closing: string
  /** То же в килограммах. */
  kg: string
  /** Средний расход в производство за день. Пусто, если это не действующее сырьё. */
  perDay: string | null
  /** На сколько полных дней хватит. Пусто, если расхода не было или остаток отрицательный. */
  coverDays: number | null
  /** С какого дня известно движение, если это позже начала COVER_DAYS дней: средний расход тогда занижен. */
  historyFrom: string | null
  lastMove: string | null
  lastCount: string | null
  low: boolean
  /** Остаток есть, а движения не было IDLE_DAYS дней или дольше. */
  idle: boolean
  /** Запас без округления, для порядка. */
  cover: Decimal | null
}

export function stockItem(product: ProductState, closing: string, entries: Parameters<typeof stockCover>[1], marks: Marks | undefined, date: string): StockItem {
  const { firstEntry = null, lastEntry = null, firstCount = null, lastCount = null } = marks ?? {}
  // Запас в днях считается только для действующего сырья.
  const isActiveRaw = product.kind === 'raw' && product.status === 'active'
  const cover = isActiveRaw ? stockCover(closing, entries) : null
  // Начальный остаток действует на конец своего дня, поэтому движение известно со следующего.
  const known = [firstEntry, firstCount && addDays(firstCount, 1)].filter((day) => day !== null).sort()[0]
  const stillSince = lastEntry ?? firstCount
  const isNegative = closing.startsWith('-')
  return {
    product, closing, kg: new Decimal(closing).times(product.kgPerPack ?? 1).toFixed(),
    perDay: isActiveRaw ? usedInProduction(entries).div(COVER_DAYS).toDecimalPlaces(3).toFixed() : null,
    coverDays: cover === null || isNegative ? null : fullDays(cover),
    historyFrom: isActiveRaw && known !== undefined && known > addDays(date, 1 - COVER_DAYS) ? known : null,
    lastMove: lastEntry, lastCount, low: isActiveRaw && isLow(closing, cover),
    idle: !isNegative && closing !== '0' && stillSince !== null && stillSince <= addDays(date, -IDLE_DAYS), cover,
  }
}

/** Разделы формы дня. finished — вместе с Pop Ice, raw — вместе с сырьём рулонов, lem_sale — размеры на продажу без L и PP: те же группы, что у главных чисел отчёта. */
export const stockParts = ['lem', 'lem_sale', 'raw', 'semi', 'finished', 'pop_ice', 'waste', 'roll', 'pp_finished', 'pp_raw', 'pp_waste'] as const
export type StockPart = (typeof stockParts)[number]
export const stockShows = ['all', 'low', 'zero', 'idle'] as const
export type StockShow = (typeof stockShows)[number]
export const stockSorts = ['form', 'name', 'cover', 'balance', 'last_move'] as const
export type StockSort = (typeof stockSorts)[number]
export interface StockFilter { show?: StockShow | undefined; part?: StockPart | undefined; q?: string | undefined; sort?: StockSort | undefined }

/** Приводит название или запрос к виду для поиска: «10х20», «10 * 20» и «10X20» — одно и то же (PRD-9). */
export const foldName = (text: string): string => text.toUpperCase().replace(/[Х*×]/g, 'X').replace(/,/g, '.').replace(/\s+/g, '')

const inShow: Record<StockShow, (item: StockItem) => boolean> = {
  all: () => true, low: (item) => item.low, zero: (item) => item.closing === '0', idle: (item) => item.idle,
}
const inPart = ({ product }: StockItem, part: StockPart): boolean =>
  (part === 'lem_sale' ? flowGroup(product) === 'lem' : part === 'finished' || part === 'raw' ? product.kind === part : sectionOf(product) === part)

/** Минус раньше всего, без расхода — в конце. */
const coverRank = ({ closing, cover }: StockItem): Decimal => new Decimal(closing.startsWith('-') ? -Infinity : (cover ?? Infinity))
const order: Record<StockSort, (a: StockItem, b: StockItem) => number> = {
  form: () => 0,
  name: (a, b) => a.product.name.localeCompare(b.product.name, 'en', { numeric: true }),
  cover: (a, b) => coverRank(a).cmp(coverRank(b)),
  // Упаковки сравниваются с килограммами по весу.
  balance: (a, b) => new Decimal(b.kg).cmp(a.kg),
  // Давнее первым, без движения — раньше всех не ставим: дата неизвестна.
  last_move: (a, b) => (a.lastMove ?? '9999').localeCompare(b.lastMove ?? '9999'),
}
/** Порядок, если его не выбрали. */
export const defaultSort = (show: StockShow = 'all'): StockSort => (show === 'low' ? 'cover' : show === 'idle' ? 'last_move' : 'form')

/** Отбирает и упорядочивает позиции. Скрытые остаются, только пока у них есть остаток. */
export function stockList(items: readonly StockItem[], { show = 'all', part, q = '', sort = defaultSort(show) }: StockFilter): StockItem[] {
  const text = foldName(q)
  return items
    .filter((item) => (item.product.status === 'active' || item.closing !== '0') && inShow[show](item) && (!part || inPart(item, part)))
    .filter(({ product }) => foldName(product.name).includes(text) || (product.size !== null && sizeCode(product.size).startsWith(text)))
    // Сортировка устойчивая: равные остаются в порядке формы.
    .sort(order[sort])
}

/** Общий вес позиций. */
export const stockWeight = (items: readonly StockItem[]): string => Decimal.sum(0, ...items.map(({ kg }) => kg)).toFixed()
