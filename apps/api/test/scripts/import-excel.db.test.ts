import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { buildPlan } from '../../src/application/production/import/build-plan.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { countPersonData, replaceProduction } from '../../src/infrastructure/db/import-store.ts'
import { readWorkbook } from '../../src/infrastructure/excel/read-workbook.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, migrationsUrl, resetDb } from '../db/helpers.ts'
import { makeWorkbook } from '../excel/make-workbook.ts'

const db = createDb(migrationsUrl)
let jenis: string
let lem: string
beforeAll(async () => {
  jenis = await makeWorkbook([
    { title: 'JANUARI', from: '2026-01-30', days: 2, rows: [['BIJI PPY', 100, [50, 20.5], [null, 10]], ['PP PACK', null, [7, 2]], ['PIGMENT V', null]] },
    { title: 'FEBRUARI', from: '2026-02-01', days: 2, rows: [['BIJI PPY', 130, [1, null]], ['PP PACK', 5], ['PIGMENT V', null]] },
  ])
  lem = await makeWorkbook([{ title: 'JANUARI', a1: 'UKURAN M.LEM', from: '2026-01-30', days: 4, rows: [['10X20', 8, [null, 3]], ['12X30X0,8 L', null, [7, 1]]] }])
})
beforeEach(resetDb)
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

function run(args: string[], { url = migrationsUrl as string | null, answer = '', cwd = undefined as string | undefined } = {}): Promise<{ code: number | null; output: string }> {
  const { MIGRATIONS_DATABASE_URL: _, INIT_CWD: __, ...env } = process.env
  return new Promise((done) => {
    const child = spawn(process.execPath, ['scripts/import-excel.ts', ...args], {
      cwd: resolve(import.meta.dirname, '../..'),
      env: { ...env, ...(url ? { MIGRATIONS_DATABASE_URL: url } : {}), ...(cwd ? { INIT_CWD: cwd } : {}) },
    })
    let output = ''
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { output += chunk })
    child.stdin.end(answer)
    child.on('close', (code) => done({ code, output }))
  })
}
const files = () => ['--jenis', jenis, '--mesin-lem', lem]
const load = (options?: Parameters<typeof run>[1]) => run([...files(), '--replace'], options)
const saved = async () => ({
  products: [...(await admin`select name, kind, line, unit, is_pp_pack, status, size_width, size_mark, created_by from app.products order by name`)],
  entries: [...(await admin`select name, work_date::text as date, qty_in, qty_out, in_is_auto, d.updated_by from app.day_entries d join app.products p on p.id = d.product_id order by name, date`)],
  counts: [...(await admin`select name, count_date::text as date, qty, source, note from app.stock_counts c join app.products p on p.id = c.product_id order by name, date`)],
  days: (await admin`select work_date::text as date from app.work_days order by 1`).map((row) => row.date),
  imports: [...(await admin`select last_date::text as date, entry_count, jsonb_array_length(checksums) as files from app.imports`)],
})
const amount = async () => Number((await admin`select count(*) as amount from app.products`)[0]!.amount)

it('пробный запуск печатает отчёт, базу не спрашивает и не меняет', async () => {
  const { code, output } = await run(files(), { url: null })
  expect(output).toContain('Jenis Barang: 2026-01-30 — 2026-02-01')
  expect(output).toContain('База не изменена')
  expect(output).not.toContain('Строка подключения')
  expect(code).toBe(0)
  expect(await amount()).toBe(0)
})

it('загружает позиции, дни, записи и пересчёты; люди и журнал на месте', async () => {
  await insertMember({ email: 'boss@example.com', role: 'admin' })
  await admin`insert into app.audit_log (actor_kind, action, entity, entity_id, after) values ('system', 'member.added', 'member', gen_random_uuid(), '{}')`
  const { code, output } = await load()
  expect(output).toContain('Загружено')
  expect(code).toBe(0)
  expect(await saved()).toEqual({
    products: [
      { name: '10X20', kind: 'lem', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: '10.00', size_mark: null, created_by: null },
      { name: '12X30X0.8 L', kind: 'lem', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: '12.00', size_mark: 'L', created_by: null },
      { name: 'BIJI PPY', kind: 'raw', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: null, size_mark: null, created_by: null },
      { name: 'PIGMENT V', kind: 'raw', line: null, unit: 'kg', is_pp_pack: false, status: 'hidden', size_width: null, size_mark: null, created_by: null },
      { name: 'PP PACK', kind: 'raw', line: null, unit: 'kg', is_pp_pack: true, status: 'active', size_width: null, size_mark: null, created_by: null },
    ],
    entries: [
      { name: '10X20', date: '2026-01-30', qty_in: '0.00', qty_out: '3.00', in_is_auto: false, updated_by: null },
      { name: '12X30X0.8 L', date: '2026-01-30', qty_in: '7.00', qty_out: '1.00', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-01-30', qty_in: '50.00', qty_out: '20.50', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-01-31', qty_in: '0.00', qty_out: '10.00', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-02-01', qty_in: '1.00', qty_out: '0.00', in_is_auto: false, updated_by: null },
      { name: 'PP PACK', date: '2026-01-30', qty_in: '7.00', qty_out: '2.00', in_is_auto: true, updated_by: null },
    ],
    counts: [
      { name: '10X20', date: '2026-01-29', qty: '8.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: 'BIJI PPY', date: '2026-01-29', qty: '100.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: 'BIJI PPY', date: '2026-01-31', qty: '130.00', source: 'import', note: 'Excel: SALDO AWAL' },
    ],
    days: ['2026-01-30', '2026-01-31', '2026-02-01'],
    imports: [{ date: '2026-02-01', entry_count: 6, files: 2 }],
  })
  expect(await admin`select 1 from app.members`).toHaveLength(1)
  expect(await admin`select 1 from app.audit_log`).toHaveLength(1)
})

it('повторная загрузка даёт те же данные и ничего не спрашивает', async () => {
  await load()
  const before = await saved()
  expect((await load()).code).toBe(0)
  expect(await saved()).toEqual(before)
})

it.each([
  ['позиция', async (member: string) => void (await insertProduct({ created_by: member }))],
  ['исправленная позиция', async () => void (await insertProduct({ version: 2 }))],
  ['запись', async (member: string) => insertEntry({ product_id: await insertProduct(), work_date: '2026-03-01', qty_in: 1, updated_by: member })],
  ['пересчёт', async (member: string) => void (await insertCount({ product_id: await insertProduct(), count_date: '2026-03-01', qty: 1, created_by: member }))],
])('внесено людьми (%s): без слова replace данные остаются', async (_, insert) => {
  await insert(await insertMember({ email: 'boss@example.com', role: 'admin' }))
  for (const answer of ['', 'yes\n']) {
    const { code, output } = await load({ answer })
    expect(output).toContain('внесли люди')
    expect(output).toContain('Ничего не изменено')
    expect(code).toBe(1)
    expect(await amount()).toBe(1)
  }
  expect((await load({ answer: 'replace\n' })).code).toBe(0)
  expect(await amount()).toBe(5)
})

it('пока вы подтверждали, появились новые записи: загрузка останавливается', async () => {
  const plan = buildPlan([...(await readWorkbook(jenis)), ...(await readWorkbook(lem))])
  const confirmed = await countPersonData(db)
  await insertCount({ product_id: await insertProduct(), count_date: '2026-03-01', qty: 1 })
  await expect(replaceProduction(db, plan, [], confirmed)).rejects.toThrow('появились новые данные')
  expect(await amount()).toBe(1)
})

it('сбой или расхождение после вставки оставляет прежние данные', async () => {
  await load()
  const before = await saved()
  const plan = buildPlan([...(await readWorkbook(jenis)), ...(await readWorkbook(lem))])
  const none = { entries: 0, products: 0, counts: 0 }
  const [entry] = plan.entries
  await expect(replaceProduction(db, { ...plan, entries: [...plan.entries, entry!] }, [], none)).rejects.toThrow()
  await expect(replaceProduction(db, { ...plan, entries: plan.entries.slice(1) }, [], none)).rejects.toThrow('не сошл')
  await expect(replaceProduction(db, { ...plan, counts: plan.counts.slice(1) }, [], none)).rejects.toThrow('не сошл')
  expect(await saved()).toEqual(before)
})

it('пути к файлам считаются от папки, где вызвали команду', async () => {
  const args = ['--jenis', basename(jenis), '--mesin-lem', lem]
  expect((await run(args, { url: null, cwd: dirname(jenis) })).code).toBe(0)
})

it('понятные ошибки, код 1, без технических подробностей', async () => {
  const broken = await makeWorkbook([{ title: 'JANUARI', from: '2026-01-01', days: 1, rows: [['EMBER', 1, [1, null]]] }])
  const text = `${broken}.txt`
  await writeFile(text, 'не таблица')
  for (const [args, expected] of [
    [['--jenis', broken, '--mesin-lem', lem], 'JANUARI!A3'],
    [['--jenis', lem, '--mesin-lem', jenis], 'Mesin Lem'],
    [['--jenis', jenis], 'Запуск:'],
    [['--jenis', jenis, '--jenis', jenis, '--mesin-lem', lem], 'Запуск:'],
    [[...files(), '--force'], 'Запуск:'],
    [['--jenis', '/нет/такого.xlsx', '--mesin-lem', lem], 'Файл не найден'],
    [['--jenis', text, '--mesin-lem', lem], 'Не удалось прочитать'],
  ] as const) {
    const { code, output } = await run([...args], { url: null })
    expect(output).toContain(expected)
    expect(output).not.toMatch(/\bat .*\.ts:\d+/)
    expect(code).toBe(1)
  }
})

it.each(['postgresql://postgres:very-secret@127.0.0.1:1/postgres', 'postgres:very-secret@host', migrationsUrl.replace(':postgres@', ':very-secret@')])(
  'при ошибке подключения пароль не выводится',
  async (url) => {
    const { code, output } = await load({ url })
    expect(code).toBe(1)
    expect(output).toContain('Не удалось')
    expect(output).not.toContain('very-secret')
  },
)

it('строка роли API не подходит, и команда говорит, какая нужна', async () => {
  const { code, output } = await load({ url: apiUrl })
  expect(code).toBe(1)
  expect(output).toContain('MIGRATIONS_DATABASE_URL')
})
