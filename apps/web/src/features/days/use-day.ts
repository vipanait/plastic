import type { Day, DayIssue, DayProduct, DayStage, DayWarning, Inks, SaveDay, StageMark } from '@plastic/contracts'
import {
  checkAmounts, closingBalance, type Column, type DayAmounts, emptyAmounts, findWarnings, firstShortage, type OutReason, parseQuantity, sameAmounts,
  stageOf, sumOfSizesL, type Warning, withPrinting,
} from '@plastic/domain'
import { computed, ref } from 'vue'
import { type Api, ApiError } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'
import { foldName } from '../../shared/fold-name.ts'
import { type SectionKey, sectionKeys, sectionOf } from '../../shared/sections.ts'

/** Числа в том виде, как их набрал человек. */
export interface Draft { in: string; returned: string; out: string; outOther: string; outReason: OutReason | null; inIsAuto: boolean }
const numberFields = ['in', 'returned', 'out', 'outOther'] as const
/** В порядке, в котором человек проходит строку: сначала поля в списке, потом «Подробнее». */
const wrongFields = ['in', 'out', 'returned', 'outOther', 'reason', 'parts'] as const
export type WrongField = (typeof wrongFields)[number]
/** Куда привести человека. Без поля — просто к строке. */
export interface Target { id: string; field?: WrongField | undefined }
/** id элемента страницы. Названия и переводы для поиска не годятся: они повторяются и меняются. */
export const placeId = (id: string, place: Exclude<WrongField, 'parts'> | 'details'): string => `day-${id}-${place}`

export interface Row {
  product: DayProduct
  draft: Draft
  /** Поля, которые не читаются как число, reason — не выбрана причина, parts — часть больше целого, и неясно, какое число исправлять. */
  wrong: Partial<Record<WrongField, true>>
  changed: boolean
  /** Человек внёс приход или расход. Автоматический приход PP PACK не считается. */
  filled: boolean
  /** Стоит показывать, даже если позиции без чисел скрыты. */
  listed: boolean
  /** Остаток на конец дня. Пусто, пока числа не читаются. */
  closing: string | null
  warnings: Warning[]
  /** Сколько не хватает, если после правки остаток станет меньше нуля. */
  shortage: string | null
}

/** printing — рулоны, отданные на печать: вносят только эту часть их расхода (PRD-16). */
export type SectionName = SectionKey | 'printing'
/** Краска и растворитель на печать: только расход, без остатка (PRD-16). На фабрике их зовут так на любом языке. */
export const inkNames = { ink_kg: 'CAT', thinner_l: 'TINER' } as const satisfies Record<keyof Inks, string>
export type InkField = keyof Inks
const inkFields = Object.keys(inkNames) as InkField[]
/** По каким словам их находит поиск: в английской подписи есть и перевод. */
const inkWords = { ink_kg: ['CAT', 'ink'], thinner_l: ['TINER', 'thinner'] } as const satisfies Record<InkField, readonly string[]>
export const isInk = (id: string): id is InkField => id in inkNames
export interface InkRow { field: InkField; text: string; wrong: boolean; changed: boolean }

export interface Section {
  key: SectionName
  rows: Row[]
  /** Сколько строк внесено и сколько полей с ошибкой во всём разделе, а не только в найденном. */
  filled: number
  wrong: number
}

export interface Conflict { productId: string; name: string; column: Column; mine: string; minePart: string; theirs: string; theirsPart: string }
/** taken — у рулона появился расход по другой причине, и печать в него не внести. */
export type SaveResult = 'saved' | 'taken' | 'invalid' | 'confirm' | 'shortage' | 'conflict'

const read = (text: string): string => (text.trim() === '' ? '0' : parseQuantity(text))
const readable = (text: string): boolean => {
  try {
    read(text)
    return true
  } catch {
    return false
  }
}

/** Что записано в базе. Приход PP PACK считает система, пока его не изменил человек. */
const stored = ({ entry, is_pp_pack }: DayProduct): DayAmounts =>
  entry
    ? { in: entry.in, returned: entry.returned, out: entry.out, outOther: entry.out_other, outReason: entry.out_reason, inIsAuto: entry.in_is_auto }
    : { ...emptyAmounts, inIsAuto: is_pp_pack }

const columnFields = { in: ['in', 'returned', 'inIsAuto'], out: ['out', 'outOther', 'outReason'] } as const
const partField = { in: 'returned', out: 'outOther' } as const
const pick = (draft: Draft, column: Column): Partial<Draft> => Object.fromEntries(columnFields[column].map((field) => [field, draft[field]]))

/** «1,5» и «1.5» — одно число: язык могли сменить во время ввода. */
function sameField(field: keyof Draft, a: Draft, b: Draft): boolean {
  if (field === 'in' && a.inIsAuto && b.inIsAuto) return true
  if (field === 'inIsAuto' || field === 'outReason') return a[field] === b[field]
  return a[field] === b[field] || (readable(a[field]) && readable(b[field]) && read(a[field]) === read(b[field]))
}

/** Форма одного дня: введённые числа живут здесь, пока их не сохранят. stage — показать только позиции этапа, null — все. */
export function useDay(api: Pick<Api, 'getDay' | 'saveDay' | 'markStage'>, date: string, format: (value: string) => string, stage: DayStage | null = null) {
  const day = ref<Day | null>(null)
  const drafts = ref<Record<string, Draft>>({})
  /** Сколько рулона ушло на печать. Остальной его расход вносят в другом этапе, поэтому здесь его не храним. */
  const prints = ref<Record<string, string>>({})
  const inkDrafts = ref<Partial<Inks>>({})
  const isPrinting = (product: DayProduct) => stage === 'sablon' && product.kind === 'roll'
  const loading = ref(false)
  const busy = ref(false)
  /** Ключ текста, если день не загрузился. */
  const error = ref<string | null>(null)
  const query = ref('')
  const onlyFilled = ref(false)
  /** О чём сервер спросил или почему отказал. */
  const issues = ref<DayIssue[]>([])
  const confirmed = ref<DayWarning[]>([])
  const conflicts = ref<Conflict[]>([])
  /** Рулоны, в которые печать не внести: названия для сообщения. */
  const taken = ref<string[]>([])
  let theirs: Record<string, Draft> = {}

  const toText = (value: string) => (value === '0' ? '' : format(value))
  const toDraft = (amounts: DayAmounts): Draft => ({
    in: toText(amounts.in), returned: toText(amounts.returned), out: toText(amounts.out), outOther: toText(amounts.outOther),
    outReason: amounts.outReason, inIsAuto: amounts.inIsAuto,
  })

  function printed(product: DayProduct, text: string): Draft {
    const draft = toDraft(readable(text) ? withPrinting(stored(product), read(text), false) : stored(product))
    return { ...draft, outOther: text }
  }

  const sizesL = computed(() =>
    sumOfSizesL((day.value?.products ?? []).filter((product) => product.size_mark === 'L').map((product) => {
      const text = drafts.value[product.id]?.in
      return { mark: 'L', in: text === undefined ? stored(product).in : readable(text) ? read(text) : '0' }
    })))

  function build(product: DayProduct, edited: Draft | undefined, sum: string): Row {
    const before = stored(product)
    const draft = edited ? { ...edited } : toDraft(before)
    if (draft.inIsAuto) draft.in = toText(sum)
    const row: Row = { product, draft, wrong: {}, changed: true, filled: true, listed: true, closing: null, warnings: [], shortage: null }
    for (const field of numberFields) if (!readable(draft[field])) row.wrong[field] = true
    if (Object.keys(row.wrong).length > 0) return row

    const outOther = read(draft.outOther)
    const amounts: DayAmounts = {
      in: read(draft.in), returned: read(draft.returned), out: read(draft.out), outOther, inIsAuto: draft.inIsAuto,
      // Без другого расхода причина не нужна, даже если её успели выбрать.
      outReason: outOther === '0' ? null : draft.outReason,
    }
    // Автоматический приход пересчитает сервер, отправлять его не нужно.
    row.changed = !sameAmounts(amounts, amounts.inIsAuto && before.inIsAuto ? { ...before, in: amounts.in } : before)
    row.filled = (amounts.in !== '0' && !amounts.inIsAuto) || amounts.out !== '0'
    row.listed = row.filled || amounts.in !== '0' || edited !== undefined
    const stock = { opening: product.opening, count: product.count, later: [] }
    row.closing = closingBalance(stock, amounts)
    row.warnings = findWarnings(product.kind, amounts, before, {
      inMax: product.usual.in_max, inCount: product.usual.in_count, outMax: product.usual.out_max, outCount: product.usual.out_count,
      entries: product.usual.entries, inFilled: product.usual.in_filled, outFilled: product.usual.out_filled,
    })
    if (firstShortage(date, stock, before, amounts)) row.shortage = row.closing.replace('-', '')
    if (outOther !== '0' && amounts.outReason === null) row.wrong.reason = true
    try {
      checkAmounts(row.wrong.reason ? { ...amounts, outReason: 'other' } : amounts)
    } catch {
      row.wrong.parts = true
    }
    return row
  }

  // Позиций сотни, а меняется одна: остальные строки не пересчитываем при каждом нажатии.
  const untouched = computed(() => new Map((day.value?.products ?? []).map((product) => [product.id, build(product, undefined, stored(product).in)])))
  const rows = computed(() =>
    (day.value?.products ?? []).map((product) => {
      const print = prints.value[product.id]
      const edited = print === undefined ? drafts.value[product.id] : printed(product, print)
      return edited || product.is_pp_pack ? build(product, edited, sizesL.value) : untouched.value.get(product.id)!
    }))
  const inks = computed((): InkRow[] => inkFields.map((field) => {
    const saved = day.value?.inks[field] ?? '0'
    const text = inkDrafts.value[field] ?? toText(saved)
    const wrong = !readable(text)
    return { field, text, wrong, changed: wrong || read(text) !== saved }
  }))
  const changed = computed(() => rows.value.filter((row) => row.changed))
  const changes = computed(() => changed.value.length + inks.value.filter((ink) => ink.changed).length)
  const dirty = computed(() => changes.value > 0)

  const wrongIn = (list: Row[]): Target[] => list.flatMap(({ product, wrong }) => wrongFields.filter((field) => wrong[field]).map((field) => ({ id: product.id, field })))
  /** Остальные позиции дня нужны расчётам: PP PACK складывается из размеров другого этапа. */
  const own = computed(() => (stage === null ? rows.value : rows.value.filter((row) => stageOf(row.product) === stage || isPrinting(row.product))))
  /** Вся форма по порядку, без поиска и фильтра. */
  const full = computed((): Section[] => {
    const section = (key: SectionName, all: Row[], isFilled: (row: Row) => boolean): Section =>
      ({ key, rows: all, filled: all.filter(isFilled).length, wrong: wrongIn(all).length })
    const rest = sectionKeys.map((key) => section(key, own.value.filter((row) => sectionOf(row.product) === key && !isPrinting(row.product)), (row) => row.filled))
    return stage === 'sablon' ? [section('printing', own.value.filter((row) => isPrinting(row.product)), (row) => row.draft.outReason === 'sablon'), ...rest] : rest
  })
  const mistakes = computed((): Target[] => [
    ...full.value.flatMap((section) => wrongIn(section.rows)), ...inks.value.filter((ink) => ink.wrong).map(({ field }) => ({ id: field, field: 'out' as const })),
  ])
  const matches = (row: Row) => foldName(row.product.name).includes(foldName(query.value))
  const sections = computed(() => full.value
    .map((section) => ({ ...section, rows: section.rows.filter((row) => (!onlyFilled.value || row.listed) && matches(row)) }))
    .filter((section) => section.rows.length > 0))
  /** Краска нужна в Sablon и в общей форме. Поиск и фильтр действуют и на неё. */
  const foundInks = computed(() => (stage === 'sablon' || stage === null ? inks.value.filter(({ field }) => inkWords[field].some((word) => foldName(word).includes(foldName(query.value)))) : []))
  const shownInks = computed(() => foundInks.value.filter((ink) => !onlyFilled.value || ink.text.trim() !== '' || ink.changed))
  const nothingFound = computed(() => sections.value.length + shownInks.value.length === 0)
  /** Список пуст только из-за фильтра: без него запрос что-то находит. */
  const hiddenByFilter = computed(() => onlyFilled.value && nothingFound.value && (own.value.some(matches) || foundInks.value.length > 0))

  /** Снимает только то, что прячет позицию, и называет её раздел. */
  function reveal(id: string): SectionName | null {
    const row = own.value.find((item) => item.product.id === id)
    if (!row) return null
    if (!row.listed) onlyFilled.value = false
    if (!matches(row)) query.value = ''
    return isPrinting(row.product) ? 'printing' : sectionOf(row.product)
  }

  /** Куда вести, если сервер назвал позицию другого этапа: приход PP PACK, например, меняют размеры L. */
  function inStage(id: string): string | undefined {
    if (own.value.some((row) => row.product.id === id)) return id
    const mine = own.value.filter((row) => row.changed)
    return (mine.find((row) => row.product.size_mark === 'L') ?? mine[0])?.product.id
  }

  async function load(): Promise<void> {
    loading.value = true
    try {
      day.value = await api.getDay(date)
      error.value = null
    } catch (cause) {
      error.value = errorKey(cause)
    } finally {
      loading.value = false
    }
  }

  function edit(id: string, change: Partial<Draft>): void {
    const row = rows.value.find((item) => item.product.id === id)
    if (!row) return
    if (isPrinting(row.product)) {
      if (change.outOther !== undefined) prints.value[id] = change.outOther
      confirmed.value = confirmed.value.filter((item) => item.product_id !== id)
      return
    }
    const byHand = change.in !== undefined ? { inIsAuto: false } : {}
    drafts.value[id] = { ...row.draft, ...byHand, ...change }
    // Подтверждали прежнее число. У размера L вместе с ним изменился и PP PACK.
    const pack = row.product.size_mark === 'L' ? rows.value.find((item) => item.product.is_pp_pack)?.product.id : undefined
    confirmed.value = confirmed.value.filter((item) => item.product_id !== id && item.product_id !== pack)
  }

  function editInk(field: InkField, text: string): void {
    inkDrafts.value[field] = text
  }

  async function save(): Promise<SaveResult> {
    if (mistakes.value.length > 0) return 'invalid'
    busy.value = true
    try {
      return await send(true)
    } finally {
      busy.value = false
    }
  }

  async function send(mayRepeat: boolean): Promise<SaveResult> {
    if (!dirty.value) return 'saved'
    const body: SaveDay = {
      entries: changed.value.map(({ product, draft }) => ({
        product_id: product.id, version: product.entry?.version ?? 0, in: read(draft.in), returned: read(draft.returned), out: read(draft.out),
        out_other: read(draft.outOther), out_reason: read(draft.outOther) === '0' ? null : draft.outReason, in_is_auto: draft.inIsAuto,
      })),
      confirmed: confirmed.value,
      ...(inks.value.some((ink) => ink.changed)
        ? { inks: { before: day.value!.inks, after: Object.fromEntries(inks.value.map(({ field, text }) => [field, read(text)])) as Inks } } : {}),
    }
    try {
      day.value = await api.saveDay(date, body)
      drafts.value = {}
      prints.value = {}
      inkDrafts.value = {}
      confirmed.value = []
      issues.value = []
      return 'saved'
    } catch (cause) {
      if (!(cause instanceof ApiError)) throw cause
      if (cause.code === 'CONFIRMATION_REQUIRED' || cause.code === 'NOT_ENOUGH_STOCK') {
        issues.value = cause.items
        return cause.code === 'CONFIRMATION_REQUIRED' ? 'confirm' : 'shortage'
      }
      if (cause.code === 'VERSION_CONFLICT' || cause.code === 'PRODUCT_NOT_FOUND') await merge()
      if (cause.code !== 'VERSION_CONFLICT') throw cause
      if (taken.value.length > 0) return 'taken'
      if (conflicts.value.length > 0) return 'conflict'
      if (!mayRepeat) throw cause
      return send(false)
    }
  }

  /** Отметка этапа. Сначала сохраняют числа: ответ заменяет день целиком. */
  async function mark(value: StageMark | null): Promise<void> {
    if (stage === null) return
    busy.value = true
    try {
      day.value = await api.markStage(date, stage, value)
    } finally {
      busy.value = false
    }
  }

  /**
   * Пока я вносил общий расход рулона, этап Sablon внёс или исправил печать. Это часть расхода, поэтому мой расход остаётся, а печать берётся его.
   * settled — кроме печати там ничего не меняли, и спрашивать не о чем.
   */
  function addPrinting(before: Draft, mine: Draft, now: Draft): { draft: Draft; settled: boolean } | null {
    const maybePrinted = [before, now].every(({ outReason }) => outReason === null || outReason === 'sablon')
    const partIsMine = !sameField('outOther', mine, before) || mine.outReason !== before.outReason
    if (!maybePrinted || partIsMine || sameField('outOther', now, before) || !readable(mine.out)) return null
    const print = (draft: Draft, keepTotal: boolean) =>
      withPrinting({ ...emptyAmounts, out: read(draft.out), outOther: read(draft.outOther), outReason: draft.outReason }, read(now.outOther), keepTotal)
    return { draft: toDraft(print(mine, true)), settled: [true, false].some((keepTotal) => print(before, keepTotal).out === read(now.out)) }
  }

  /** Перечитывает день и накладывает на него мои числа. Вопрос остаётся, только если одну колонку изменили оба. */
  async function merge(): Promise<void> {
    const old = new Map((day.value?.products ?? []).map((product) => [product.id, toDraft(stored(product))]))
    const fresh = await api.getDay(date)
    const found: Conflict[] = []
    const next: Record<string, Draft> = {}
    theirs = {}
    taken.value = []
    for (const product of fresh.products) {
      const mine = drafts.value[product.id]
      const before = old.get(product.id)
      const print = prints.value[product.id]
      if (print !== undefined && before) {
        // Общий расход мог внести другой человек: он пересчитается сам. Вопрос — только если изменили и печать.
        const now = toDraft(stored(product))
        if (now.outReason !== null && now.outReason !== 'sablon') {
          delete prints.value[product.id]
          if (!sameField('outOther', before, { ...before, outOther: print })) taken.value.push(product.name)
          continue
        }
        const changedPart = !(sameField('outOther', now, before) && now.outReason === before.outReason)
        if (changedPart && !sameField('outOther', now, { ...now, outOther: print })) {
          found.push({ productId: product.id, name: product.name, column: 'out', mine: print || '0', minePart: '', theirs: now.outOther || '0', theirsPart: '' })
        }
        continue
      }
      if (!mine || !before) continue
      const now = toDraft(stored(product))
      const draft = { ...mine }
      const printing = addPrinting(before, mine, now)
      if (printing) Object.assign(draft, pick(printing.draft, 'out'))
      for (const column of ['in', 'out'] as const) {
        const same = (a: Draft, b: Draft) => columnFields[column].every((field) => sameField(field, a, b))
        if (same(now, before) || same(now, mine)) continue
        if (same(mine, before)) Object.assign(draft, pick(now, column))
        else if (column === 'in' || !printing?.settled) {
          const part = partField[column]
          found.push({ productId: product.id, name: product.name, column, mine: draft[column] || '0', minePart: draft[part], theirs: now[column] || '0', theirsPart: now[part] })
        }
      }
      next[product.id] = draft
      theirs[product.id] = now
    }
    for (const { field, text, changed: isMine } of inks.value) {
      const [before, now] = [day.value?.inks[field] ?? '0', fresh.inks[field]]
      if (!isMine) delete inkDrafts.value[field]
      else if (now !== before && now !== read(text)) {
        found.push({ productId: field, name: inkNames[field], column: 'out', mine: text || '0', minePart: '', theirs: toText(now) || '0', theirsPart: '' })
      }
    }
    day.value = fresh
    drafts.value = next
    conflicts.value = found
    // Подтверждали прежний день. Если вопрос остался, сервер задаст его снова.
    confirmed.value = []
  }

  return {
    day, rows, sections, shownInks, nothingFound, changes, dirty, loading, busy, error, query, onlyFilled, issues, conflicts, sizesL, mistakes, hiddenByFilter, load, edit, editInk, save, mark, reveal, inStage, taken,
    /** Человек подтвердил все заданные вопросы. */
    confirm(): Promise<SaveResult> {
      confirmed.value = [...confirmed.value, ...issues.value.map(({ product_id, code, column }) => ({ product_id, code, ...(column ? { column } : {}) }))]
      return save()
    },
    /** Выбор по каждому расхождению, в порядке conflicts. */
    resolve(choices: readonly ('mine' | 'theirs')[]): Promise<SaveResult> {
      conflicts.value.forEach(({ productId, column }, index) => {
        if (choices[index] !== 'theirs') return
        if (isInk(productId)) delete inkDrafts.value[productId]
        else if (productId in prints.value) delete prints.value[productId]
        else Object.assign(drafts.value[productId]!, pick(theirs[productId]!, column))
      })
      conflicts.value = []
      return save()
    },
  }
}
export type DayForm = ReturnType<typeof useDay>
