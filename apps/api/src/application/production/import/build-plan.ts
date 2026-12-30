import { compareProducts, parseRoll, parseSize, Product, type ProductDetails, ProductionError, type ProductState } from '@plastic/domain'
import { cleanJenisName, jenisBarang, latin, PP_PACK, sizeAliases } from './jenis-barang.ts'
import type { ImportReport } from './report.ts'
import { printedRolls, rollMaterials } from './roll-pp.ts'
import { ImportProblem, place, type Sheet, type SheetDay, type SheetKind, sheetKinds } from './sheets.ts'

export interface PlannedEntry { productId: string; date: string; in: string; out: string; inIsAuto: boolean }
export interface PlannedCount { productId: string; date: string; qty: string; note: string }
export interface ImportPlan {
  products: ProductState[]
  entries: PlannedEntry[]
  counts: PlannedCount[]
  lastDate: string
  /** Числа прямо из Excel: с ними сверяется база после загрузки. Без позиций, у которых в Excel остатка нет. */
  expected: { balances: Map<string, string>; months: ImportReport['months'] }
  report: ImportReport
}

/** Расхождение до 0,05 — округление, а не правка остатка. */
const TOLERANCE = 5
const kinds = sheetKinds

const text = (hundredths: number) => String(hundredths / 100)
const moves = (day: SheetDay | undefined) => day !== undefined && (day.in !== 0 || day.out !== 0)
const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => void (map.get(key)?.push(value) ?? map.set(key, [value]))

interface Position { opening: number | null; closing: number | null; days: Map<string, SheetDay>; rows: number[] }
/** Лист, где одинаковые позиции уже сложены. dates — только дни, которые берутся с этого листа. */
interface Page { kind: SheetKind; title: string; dates: string[]; positions: Map<string, Position> }

/** Превращает листы в то, что будет записано в базу. Правила: PRD-11. */
export function buildPlan(sheets: readonly Sheet[], newId: () => string = () => crypto.randomUUID()): ImportPlan {
  const names = readNames(sheets)
  checkLeftovers(sheets, names.of)
  const pages = sharePages(sheets, names.of)
  const lastDate = sheets.flatMap((sheet) => sheet.rows.flatMap((row) => [...row.days].filter(([, day]) => moves(day)).map(([date]) => date))).sort().at(-1)
  if (!lastDate) throw new ImportProblem(['В файлах нет движения'])

  const ids = new Map<string, string>()
  const idOf = (name: string) => ids.get(name) ?? ids.set(name, newId()).get(name)!
  const entries = new Map<string, { name: string; kind: SheetKind; date: string; in: number; out: number }>()
  const counts = new Map<string, PlannedCount>()
  const balances = new Map<string, number>()
  const excel = new Map<string, number | null>()
  const months = new Map<string, { kind: SheetKind; month: string; in: number; out: number }>()
  const corrections: ImportReport['corrections'] = []
  const ignored = new Map<string, ImportReport['ignored'][number]>()
  const blankOpenings: ImportReport['blankOpenings'] = []
  const gone: string[] = []
  let openings = 0

  const count = (name: string, date: string, qty: number, note: string) => {
    counts.set(`${name}|${date}`, { productId: idOf(name), date, qty: text(qty), note })
    balances.set(name, qty)
  }
  /** Сверяет остаток из Excel с расчётом и при расхождении верит Excel. */
  const compare = (name: string, date: string, qty: number, note: string) => {
    const computed = balances.get(name) ?? 0
    if (Math.abs(qty - computed) <= TOLERANCE) return
    const difference = { name, date, excel: text(qty), computed: text(computed) }
    if (date > lastDate) {
      if (!ignored.has(name)) ignored.set(name, difference)
      return
    }
    corrections.push(difference)
    count(name, date, qty, note)
  }

  for (const kind of kinds) {
    let previous: Page | undefined
    for (const page of pages.filter((candidate) => candidate.kind === kind && candidate.dates.length > 0)) {
      const before = shift(page.dates[0]!, -1)
      // Заранее подготовленный месяц: движения на нём ещё нет, поэтому он ничего не меняет.
      const prepared = before > lastDate
      for (const name of prepared ? [] : (previous?.positions.keys() ?? [])) {
        const left = balances.get(name) ?? 0
        if (!page.positions.has(name) && Math.abs(left) > TOLERANCE) {
          gone.push(`${name}: на листе ${previous!.title} остаток ${text(left)}, на листе ${page.title} такой позиции нет`)
        }
      }
      for (const [name, { opening, closing, days }] of page.positions) {
        if (!prepared) {
          idOf(name)
          if (opening !== null || !excel.has(name)) excel.set(name, opening)
        }
        if (opening === null) {
          const computed = balances.get(name) ?? 0
          if (!prepared && computed !== 0) blankOpenings.push({ name, sheet: page.title, computed: text(computed) })
        } else if (!previous && opening !== 0) {
          openings++
          count(name, before, opening, 'Excel: SALDO AWAL')
        } else compare(name, before, opening, 'Excel: SALDO AWAL')

        for (const date of page.dates) {
          const day = days.get(date)
          if (!day) continue
          if (moves(day)) {
            entries.set(`${name}|${date}`, { name, kind, date, in: day.in, out: day.out })
            const key = `${date.slice(0, 7)}|${kind}`
            const month = months.get(key) ?? { kind, month: date.slice(0, 7), in: 0, out: 0 }
            months.set(key, { ...month, in: month.in + day.in, out: month.out + day.out })
          }
          balances.set(name, (balances.get(name) ?? 0) + day.in - day.out)
          if (day.balance !== null) compare(name, date, day.balance, 'Excel: SALDO')
          if (date <= lastDate) excel.set(name, day.balance)
        }
        // Месяц мог закончиться без движения: остаток на его конец верен и для последнего дня с движением.
        if (closing !== null && !prepared) {
          compare(name, [page.dates.at(-1)!, lastDate].sort()[0]!, closing, 'Excel: TOTAL')
          excel.set(name, closing)
        }
      }
      previous = page
    }
  }
  if (gone.length > 0) throw new ImportProblem(gone)

  const moved = new Set([...entries.values()].map((entry) => entry.name))
  const products = [...ids].map(([name, id]) => {
    const { details, sortOrder } = names.known.get(name)!
    const product = Product.create(id, details, { sortOrder, createdBy: null, isPpPack: name === PP_PACK })
    if (!moved.has(name) && (balances.get(name) ?? 0) === 0 && name !== PP_PACK) product.hide('0')
    return product.state
  })
  if (sheets.some((sheet) => sheet.kind === 'roll')) products.push(Product.create(crypto.randomUUID(), printedRolls, { sortOrder: 1, createdBy: null }).state)
  products.sort(compareProducts)
  const order = new Map(products.map((product, index) => [product.name, index]))

  const sizesL = new Map<string, number>()
  for (const { name, kind, date, in: income } of entries.values()) {
    if (kind === 'lem' && parseSize(name).mark === 'L') sizesL.set(date, (sizesL.get(date) ?? 0) + income)
  }
  const list = [...entries.values()].sort((a, b) => order.get(a.name)! - order.get(b.name)! || a.date.localeCompare(b.date))
  const packs = new Map(list.filter((entry) => entry.name === PP_PACK).map((entry) => [entry.date, entry.in]))
  const days = [...new Set(list.map((entry) => entry.date))].sort()
  const shownMonths = [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month) || kinds.indexOf(a.kind) - kinds.indexOf(b.kind))
    .map((month) => ({ ...month, in: text(month.in), out: text(month.out) }))

  return {
    products,
    entries: list.map(({ name, date, in: income, out }) => ({
      productId: idOf(name), date, in: text(income), out: text(out), inIsAuto: name === PP_PACK && income === (sizesL.get(date) ?? 0),
    })),
    counts: [...counts.values()],
    lastDate,
    expected: { balances: new Map([...excel].flatMap(([name, qty]) => (qty === null ? [] : [[idOf(name), text(qty)] as const]))), months: shownMonths },
    report: {
      periods: Object.fromEntries(kinds.flatMap((kind) => {
        const own = list.filter((entry) => entry.kind === kind).map((entry) => entry.date).sort()
        return own.length > 0 ? [[kind, { first: own[0]!, last: own.at(-1)! }]] : []
      })),
      products: products.length,
      hidden: products.filter((product) => product.status === 'hidden').map((product) => product.name),
      entries: Object.fromEntries(kinds.map((kind) => [kind, list.filter((entry) => entry.kind === kind).length])) as ImportReport['entries'],
      days: days.length,
      openings,
      renamed: names.renamed,
      merged: pages.flatMap((page) => [...page.positions].filter(([, { rows }]) => rows.length > 1).map(([name, { rows }]) => ({ sheet: page.title, name, rows }))),
      corrections,
      ignored: [...ignored.values()],
      blankOpenings,
      blank: [...excel].filter(([name, qty]) => qty === null && balances.get(name) !== 0).map(([name]) => ({ name, computed: text(balances.get(name)!) })),
      ppPack: ids.has(PP_PACK)
        ? days
            .filter((date) => (packs.get(date) ?? 0) !== (sizesL.get(date) ?? 0))
            .map((date) => ({ date, excel: text(packs.get(date) ?? 0), sizes: text(sizesL.get(date) ?? 0) }))
        : [],
      missing: kinds.flatMap((kind) => missingDates(sheets.filter((sheet) => sheet.kind === kind), lastDate).map((date) => ({ kind, date }))),
      months: shownMonths,
      rounded: sheets.flatMap((sheet) => sheet.rounded),
      restored: sheets.flatMap((sheet) => sheet.restored),
      notes: sheets.flatMap((sheet) => sheet.notes),
      leftovers: sheets.flatMap(({ leftovers = [] }) => leftovers.map(({ cell, date }) => `${cell}: ${date}`)),
      countSheets: sheets.flatMap((sheet) => (sheet.countSheet === undefined ? [] : [{ sheet: place(sheet), numbers: sheet.countSheet }])),
    },
  }
}

/** Находит каждой строке позицию системы. Останавливается, если что-то не узнано. */
function readNames(sheets: readonly Sheet[]) {
  const known = new Map<string, { details: ProductDetails; sortOrder: number }>()
  const found = new Map<string, string>()
  const renamed = new Map<string, string>()
  const problems: string[] = []
  const listed = (list: readonly ProductDetails[]) => new Map(list.map((details, index) => [details.name, { details, sortOrder: index + 1 }]))
  const [jenis, materials] = [listed(jenisBarang), listed(rollMaterials)]
  const find = { lem: (raw: string) => readSize('lem', raw), roll: (raw: string) => readSize('roll', raw), jenis: (raw: string) => jenis.get(cleanJenisName(raw)), pp: (raw: string) => materials.get(raw) }
  for (const sheet of sheets) {
    const { kind, rows } = sheet
    for (const { row, name: raw } of rows) {
      const key = `${kind}|${raw}`
      if (found.has(key)) continue
      const position = find[kind](raw)
      if (!position) {
        problems.push(`${place(sheet)}!A${row}: ${kind === 'lem' || kind === 'roll' ? 'непонятный размер' : 'незнакомая позиция'} «${raw}»`)
        continue
      }
      const { name } = position.details
      known.set(name, position)
      found.set(key, name)
      const written = raw.trim().toUpperCase().replace(/\s+/g, ' ')
      if (written !== name) renamed.set(written, name)
    }
  }
  if (problems.length > 0) throw new ImportProblem(problems)
  return { known, of: (kind: SheetKind, raw: string) => found.get(`${kind}|${raw}`)!, renamed: [...renamed].map(([from, to]) => ({ from, to })) }
}

function readSize(kind: 'lem' | 'roll', raw: string): { details: ProductDetails; sortOrder: number } | null {
  try {
    const { name } = (kind === 'lem' ? parseSize : parseRoll)(latin(raw))
    return { details: { kind, name: kind === 'lem' ? (sizeAliases[name] ?? name) : name, line: null, unit: 'kg', kgPerPack: null }, sortOrder: 0 }
  } catch (error) {
    if (error instanceof ProductionError) return null
    throw error
  }
}

/** Колонки прошлого месяца можно пропустить, только если их движение уже есть на его листе: иначе оно потерялось бы. */
function checkLeftovers(sheets: readonly Sheet[], nameOf: (kind: SheetKind, raw: string) => string): void {
  const problems = sheets.flatMap(({ kind, leftovers = [] }) => leftovers.flatMap(({ cell, date, moves: list }) => list
    .filter(({ name, in: income, out }) => !sheets.some((sheet) => sheet.kind === kind && sheet.rows.some((row) => {
      const day = row.days.get(date)
      return nameOf(kind, row.name) === nameOf(kind, name) && day?.in === income && day.out === out
    })))
    .map(({ name }) => `${cell}: дата ${date} из прошлого месяца, а движения ${name} на его листе нет`)))
  if (problems.length > 0) throw new ImportProblem(problems)
}

/** Складывает одинаковые позиции и решает, с какого листа брать каждый день. */
function sharePages(sheets: readonly Sheet[], nameOf: (kind: SheetKind, raw: string) => string): Page[] {
  const pages = sheets.filter((sheet) => sheet.dates.length > 0)
    .sort((a, b) => a.dates[0]!.localeCompare(b.dates[0]!) || a.dates.at(-1)!.localeCompare(b.dates.at(-1)!))
    .map((sheet): Page => {
      const positions = new Map<string, Position>()
      for (const row of sheet.rows) {
        const name = nameOf(sheet.kind, row.name)
        const same = positions.get(name)
        positions.set(name, same ? add(same, row) : { opening: row.opening, closing: row.closing ?? null, days: row.days, rows: [row.row] })
      }
      return { kind: sheet.kind, title: place(sheet), dates: sheet.dates, positions }
    })
  const holders = new Map<string, Page[]>()
  for (const page of pages) for (const date of page.dates) push(holders, `${page.kind}|${date}`, page)

  const problems: string[] = []
  const taken = new Map<Page, string[]>()
  for (const [key, candidates] of holders) {
    const date = key.split('|')[1]!
    const active = candidates.filter((page) => [...page.positions.values()].some(({ days }) => moves(days.get(date))))
    const versions = new Set(active.map((page) => movement(page, date)))
    if (versions.size > 1) problems.push(`${date}: на листах ${active.map((page) => page.title).join(' и ')} разное движение`)
    // Без движения или с одинаковым движением берём более поздний лист: его начальный остаток относится к дню перед ним.
    push(taken, (active.length > 0 ? active : candidates).at(-1)!, date)
  }
  if (problems.length > 0) throw new ImportProblem(problems)
  const shared = pages.map((page) => ({ ...page, dates: (taken.get(page) ?? []).sort() }))
  for (const kind of kinds) {
    const own = shared.filter((page) => page.kind === kind && page.dates.length > 0)
    for (const [index, page] of own.slice(1).entries()) {
      // Остаток переходит с листа на лист, поэтому дни одного листа должны идти подряд.
      if (page.dates[0]! < own[index]!.dates.at(-1)!) problems.push(`Дни листов ${own[index]!.title} и ${page.title} перемешаны: оставьте движение за общие дни на одном из них`)
    }
  }
  if (problems.length > 0) throw new ImportProblem(problems)
  return shared
}

const movement = (page: Page, date: string) =>
  JSON.stringify([...page.positions].flatMap(([name, { days }]) => (moves(days.get(date)) ? [[name, days.get(date)!.in, days.get(date)!.out]] : [])).sort())

function add(position: Position, row: Sheet['rows'][number]): Position {
  const days = new Map(position.days)
  for (const [date, day] of row.days) {
    const same = days.get(date)
    days.set(date, same ? { in: same.in + day.in, out: same.out + day.out, balance: same.balance === null || day.balance === null ? null : same.balance + day.balance } : day)
  }
  const opening = position.opening === null && row.opening === null ? null : (position.opening ?? 0) + (row.opening ?? 0)
  return { opening, closing: position.closing, days, rows: [...position.rows, row.row] }
}

function missingDates(sheets: readonly Sheet[], lastDate: string): string[] {
  const present = new Set(sheets.flatMap((sheet) => sheet.dates))
  const missing: string[] = []
  const first = [...present].sort()[0]
  for (let date = first ?? lastDate; date < lastDate; date = shift(date, 1)) if (!present.has(date)) missing.push(date)
  return missing
}
