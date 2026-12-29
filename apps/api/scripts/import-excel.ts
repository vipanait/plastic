import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { buildPlan, type ImportPlan } from '../src/application/production/import/build-plan.ts'
import { formatReport, kindNames } from '../src/application/production/import/report.ts'
import { ImportProblem, type Sheet, type SheetKind } from '../src/application/production/import/sheets.ts'
import { createDb, type Db } from '../src/infrastructure/db/client.ts'
import { countPersonData, ImportOutcomeUnknown, replaceProduction } from '../src/infrastructure/db/import-store.ts'
import { readWorkbook } from '../src/infrastructure/excel/read-workbook.ts'
import { ask, askHidden } from './prompt.ts'

// Перенос из Excel: спецификация, PRD-11. Без --replace только проверяет файлы.
const usage = `Запуск: pnpm --filter @plastic/api import-excel --jenis <файл> --mesin-lem <файл> --roll <файл> [--replace]
Файлов за разные годы может быть несколько: повторите все параметры одинаковое число раз.
Если в пути есть пробелы, возьмите его в кавычки: "JENIS BARANG.xlsx".`
const NOTHING_CHANGED = 'Ничего не изменено.'

process.exitCode = await main()

async function main(): Promise<number> {
  const input = readArgs()
  if (!input) {
    console.error(usage)
    return 1
  }
  try {
    const sheets: Sheet[] = []
    for (const [kind, paths] of [['jenis', input.jenis], ['lem', input.lem], ['roll', input.roll]] as const) {
      for (const path of paths) sheets.push(...(await readFileOf(kind, path)))
    }
    const plan = buildPlan(sheets)
    console.log(formatReport(plan.report))
    if (plan.lastDate > today()) console.log(`\nВНИМАНИЕ: последний день с движением — ${plan.lastDate}, это в будущем. Проверьте даты.`)
    if (!input.replace) {
      console.log('\nЭто проверка. База не изменена. Чтобы загрузить данные, добавьте --replace.')
      return 0
    }
    return await load(plan, [...input.jenis, ...input.lem, ...input.roll])
  } catch (error) {
    if (!(error instanceof ImportProblem)) throw error
    console.error(`${error.message}\n${NOTHING_CHANGED}`)
    return 1
  }
}

async function load(plan: ImportPlan, paths: string[]): Promise<number> {
  const checksums = await Promise.all(paths.map(async (path) => createHash('sha256').update(await readFile(path)).digest('hex')))
  const saved = process.env.MIGRATIONS_DATABASE_URL
  const url = (saved ?? (await askHidden('\nСтрока подключения MIGRATIONS_DATABASE_URL (ввод не виден): '))).trim()
  if (url === '') {
    console.error(`Строка подключения не введена. ${NOTHING_CHANGED}`)
    return 1
  }
  let db: Db | undefined
  try {
    db = createDb(url)
    console.log(`\n${target(url)}${saved === undefined ? '' : ', строка взята из переменной MIGRATIONS_DATABASE_URL'}`)
    const person = await countPersonData(db)
    if (person.entries + person.products + person.counts > 0) {
      console.log(`\nВ базе есть данные, которые внесли люди: записей — ${person.entries}, позиций — ${person.products}, пересчётов — ${person.counts}.`)
      const answer = await ask('Они будут удалены навсегда. Чтобы продолжить, введите replace: ')
      if (answer.trim() !== 'replace') {
        console.log(`\n${NOTHING_CHANGED}`)
        return 1
      }
    }
    await replaceProduction(db, plan, checksums, person)
    console.log(`\nЗагружено: позиций — ${plan.products.length}, записей — ${plan.entries.length}, пересчётов — ${plan.counts.length}. Остатки и суммы сверены с Excel.`)
    return 0
  } catch (error) {
    if (error instanceof ImportProblem) throw error
    if (error instanceof ImportOutcomeUnknown) {
      console.error('Связь прервалась во время сохранения. Загрузились данные или нет, неизвестно. Запустите команду ещё раз: повтор безопасен.')
      return 1
    }
    // Текст ошибки базы не выводим: в нём может быть строка подключения.
    const { code, cause } = error as { code?: string; cause?: { code?: string } }
    const reason = cause?.code ?? code ?? 'неизвестен'
    console.error(`Не удалось загрузить данные. Код ошибки: ${reason}. ${NOTHING_CHANGED}`)
    if (reason === '55P03') console.error('База занята другой операцией. Повторите через минуту.')
    if (reason === '42P01') console.error('В базе ещё нет нужных таблиц. Дождитесь конца выпуска на GitHub.')
    if (reason === '42501') console.error('У этой роли нет прав. Нужна строка MIGRATIONS_DATABASE_URL, а не DATABASE_URL.')
    return 1
  } finally {
    await db?.$client.end({ timeout: 5 })
  }
}

function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** Какая база изменится. Пароль не показываем: берём только адрес и код проекта Supabase. */
function target(url: string): string {
  const { hostname, username } = new URL(url)
  const project = /^postgres\.([a-z]{20})$/.exec(username)?.[1]
  return `База: ${hostname}${project ? `, проект ${project}` : ''}`
}

/** В файле рулонов есть и листы сырья. */
function fileOf(kind: SheetKind) {
  return kind === 'pp' ? 'roll' : kind
}

async function readFileOf(kind: 'jenis' | 'lem' | 'roll', path: string): Promise<Sheet[]> {
  if (!existsSync(path)) throw new ImportProblem([`Файл не найден: ${path}`])
  let sheets: Sheet[]
  try {
    sheets = await readWorkbook(path)
  } catch (error) {
    if (error instanceof ImportProblem) throw error
    throw new ImportProblem([`Не удалось прочитать ${path}. Нужен файл .xlsx`])
  }
  const other = sheets.find((sheet) => fileOf(sheet.kind) !== kind)
  if (other) throw new ImportProblem([`Файл ${basename(path)}, лист ${other.title}: это ${kindNames[other.kind]}, а ожидается ${kindNames[kind]}`])
  if (kind === 'roll') {
    const missing = (['roll', 'pp'] as const).find((needed) => !sheets.some((sheet) => sheet.kind === needed && sheet.dates.length > 0))
    if (missing) throw new ImportProblem([`Файл ${basename(path)}: нет листов ${kindNames[missing]}`])
  }
  return sheets
}

function readArgs(): { jenis: string[]; lem: string[]; roll: string[]; replace: boolean } | null {
  try {
    const { values } = parseArgs({
      options: { jenis: { type: 'string', multiple: true }, 'mesin-lem': { type: 'string', multiple: true }, roll: { type: 'string', multiple: true }, replace: { type: 'boolean' } },
    })
    // pnpm запускает команду из apps/api, а путь человек пишет от своей папки.
    const from = process.env.INIT_CWD ?? process.cwd()
    const [jenis = [], lem = [], roll = []] = [values.jenis, values['mesin-lem'], values.roll].map((paths) => (paths ?? []).map((path) => resolve(from, path)))
    return jenis.length > 0 && jenis.length === lem.length && jenis.length === roll.length ? { jenis, lem, roll, replace: values.replace ?? false } : null
  } catch {
    return null
  }
}
