import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { type AddressInfo, connect, createServer } from 'node:net'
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
let roll: string
beforeAll(async () => {
  jenis = await makeWorkbook([
    { title: 'JANUARI', from: '2026-01-30', days: 2, rows: [['BIJI PPY', 100, [50, 20.5], [null, 10]], ['PP PACK', null, [7, 2]], ['PIGMENT V', null]] },
    { title: 'FEBRUARI', from: '2026-02-01', days: 2, rows: [['BIJI PPY', 130, [1, null]], ['PP PACK', 5], ['PIGMENT V', null]] },
  ])
  lem = await makeWorkbook([{ title: 'JANUARI', a1: 'UKURAN M.LEM', from: '2026-01-30', days: 4, rows: [['10X20', 8, [null, 3]], ['12X30X0,8 L', null, [7, 1]]] }])
  roll = await makeWorkbook(
    [{ title: 'JANUARI', a1: 'UKURAN ROLL', from: '2026-01-30', days: 2, rows: [['10X0.10', 20, [6, 4]]] }],
    [{ title: 'JENIS PP JANUARI', opening: { C: 9 }, days: [['2026-01-30', { D: 2, E: 7, Q: 1.5 }], ['2026-01-31', { E: 7 }]] }],
  )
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
const files = () => ['--jenis', jenis, '--mesin-lem', lem, '--roll', roll]
const load = (options?: Parameters<typeof run>[1]) => run([...files(), '--replace'], options)
const saved = async () => ({
  products: [...(await admin`select name, kind, line, unit, is_pp_pack, status, size_width, size_mark, created_by from app.products where line is distinct from 'pp' order by name`)],
  // Сырьё и отходы рулонов: одинаковые для любого файла.
  materials: Number((await admin`select count(*) as amount from app.products where line = 'pp'`)[0]!.amount),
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
      { name: '10X0.10', kind: 'roll', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: '10.00', size_mark: null, created_by: null },
      { name: '10X20', kind: 'lem', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: '10.00', size_mark: null, created_by: null },
      { name: '12X30X0.8 L', kind: 'lem', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: '12.00', size_mark: 'L', created_by: null },
      { name: 'BIJI PPY', kind: 'raw', line: null, unit: 'kg', is_pp_pack: false, status: 'active', size_width: null, size_mark: null, created_by: null },
      { name: 'PIGMENT V', kind: 'raw', line: null, unit: 'kg', is_pp_pack: false, status: 'hidden', size_width: null, size_mark: null, created_by: null },
      { name: 'PP PACK', kind: 'raw', line: null, unit: 'kg', is_pp_pack: true, status: 'active', size_width: null, size_mark: null, created_by: null },
    ],
    materials: 12,
    entries: [
      { name: '10X0.10', date: '2026-01-30', qty_in: '6.00', qty_out: '4.00', in_is_auto: false, updated_by: null },
      { name: '10X20', date: '2026-01-30', qty_in: '0.00', qty_out: '3.00', in_is_auto: false, updated_by: null },
      { name: '12X30X0.8 L', date: '2026-01-30', qty_in: '7.00', qty_out: '1.00', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPF', date: '2026-01-30', qty_in: '0.00', qty_out: '2.00', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-01-30', qty_in: '50.00', qty_out: '20.50', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-01-31', qty_in: '0.00', qty_out: '10.00', in_is_auto: false, updated_by: null },
      { name: 'BIJI PPY', date: '2026-02-01', qty_in: '1.00', qty_out: '0.00', in_is_auto: false, updated_by: null },
      { name: 'BS PP BLOW', date: '2026-01-30', qty_in: '1.50', qty_out: '0.00', in_is_auto: false, updated_by: null },
      { name: 'PP PACK', date: '2026-01-30', qty_in: '7.00', qty_out: '2.00', in_is_auto: true, updated_by: null },
    ],
    counts: [
      { name: '10X0.10', date: '2026-01-29', qty: '20.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: '10X20', date: '2026-01-29', qty: '8.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: 'BIJI PPF', date: '2026-01-29', qty: '9.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: 'BIJI PPY', date: '2026-01-29', qty: '100.00', source: 'import', note: 'Excel: SALDO AWAL' },
      { name: 'BIJI PPY', date: '2026-01-31', qty: '130.00', source: 'import', note: 'Excel: SALDO AWAL' },
    ],
    days: ['2026-01-30', '2026-01-31', '2026-02-01'],
    imports: [{ date: '2026-02-01', entry_count: 9, files: 3 }],
  })
  expect(await admin`select 1 from app.members`).toHaveLength(1)
  expect([...(await admin`select actor_kind, action, entity, before, after from app.audit_log order by id offset 1`)]).toEqual([{
    actor_kind: 'system', action: 'production.imported', entity: 'import', before: { entries: 0, products: 0, counts: 0 },
    after: { last_date: '2026-02-01', products: 18, entries: 9, counts: 5, checksums: Array.from({ length: 3 }, () => expect.stringMatching(/^[0-9a-f]{64}$/)) },
  }])
  expect(await admin`select 1 from app.audit_log l join app.imports i on i.id = l.entity_id`).toHaveLength(1)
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
  ['отметка этапа', async (member: string) => {
    await insertProduct()
    await admin`insert into app.work_days (work_date) values ('2026-03-01')`
    await admin`insert into app.day_stages (work_date, stage, mark, updated_by) values ('2026-03-01', 'lem', 'none', ${member})`
  }],
  ['краска', async () => {
    await insertProduct()
    await admin`insert into app.work_days (work_date, ink_kg) values ('2026-03-01', 1)`
  }],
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
  expect(await amount()).toBe(18)
  // Журнал хранит, сколько введённых людьми строк удалено.
  const [record] = await admin`select before from app.audit_log where action = 'production.imported'`
  expect(Object.values(record!.before as object).reduce((sum: number, count: number) => sum + count, 0)).toBe(1)
})

it('пока вы подтверждали, появились новые записи: загрузка останавливается', async () => {
  const plan = buildPlan((await Promise.all([jenis, lem, roll].map(readWorkbook))).flat())
  const confirmed = await countPersonData(db)
  await insertCount({ product_id: await insertProduct(), count_date: '2026-03-01', qty: 1 })
  await expect(replaceProduction(db, plan, [], confirmed)).rejects.toThrow('появились новые данные')
  expect(await amount()).toBe(1)
})

it('сбой или расхождение после вставки оставляет прежние данные', async () => {
  await load()
  const before = await saved()
  const plan = buildPlan((await Promise.all([jenis, lem, roll].map(readWorkbook))).flat())
  const none = { entries: 0, products: 0, counts: 0 }
  const [entry] = plan.entries
  await expect(replaceProduction(db, { ...plan, entries: [...plan.entries, entry!] }, [], none)).rejects.toThrow()
  await expect(replaceProduction(db, { ...plan, entries: plan.entries.slice(1) }, [], none)).rejects.toThrow('не сошл')
  await expect(replaceProduction(db, { ...plan, counts: plan.counts.slice(1) }, [], none)).rejects.toThrow('не сошл')
  expect(await saved()).toEqual(before)
})

it('пути к файлам считаются от папки, где вызвали команду', async () => {
  const args = ['--jenis', basename(jenis), '--mesin-lem', lem, '--roll', roll]
  expect((await run(args, { url: null, cwd: dirname(jenis) })).code).toBe(0)
})

it('понятные ошибки, код 1, без технических подробностей', async () => {
  const broken = await makeWorkbook([{ title: 'JANUARI', from: '2026-01-01', days: 1, rows: [['EMBER', 1, [1, null]]] }])
  const noMaterials = await makeWorkbook([{ title: 'JANUARI', a1: 'UKURAN ROLL', from: '2026-01-30', days: 1, rows: [['10X0.3', 20, [6, 4]]] }])
  const text = `${broken}.txt`
  await writeFile(text, 'не таблица')
  for (const [args, expected] of [
    [['--jenis', broken, '--mesin-lem', lem, '--roll', roll], 'JANUARI!A3'],
    [['--jenis', lem, '--mesin-lem', jenis, '--roll', roll], 'Mesin Lem'],
    [['--jenis', jenis, '--mesin-lem', roll, '--roll', lem], 'Jenis PP'],
    [['--jenis', jenis, '--mesin-lem', lem, '--roll', noMaterials], 'нет листов Jenis PP'],
    [['--jenis', jenis], 'Запуск:'],
    [['--jenis', jenis, '--mesin-lem', lem], 'Запуск:'],
    [['--jenis', jenis, ...files()], 'Запуск:'],
    [[...files(), '--force'], 'Запуск:'],
    [['--jenis', '/нет/такого.xlsx', '--mesin-lem', lem, '--roll', roll], 'Файл не найден'],
    [['--jenis', text, '--mesin-lem', lem, '--roll', roll], 'Не удалось прочитать'],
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

it('таблица занята: загрузка сдаётся через несколько секунд, прежние данные целы', async () => {
  await load()
  const before = await saved()
  const { code, output } = await admin.begin(async (tx) => {
    await tx`select 1 from app.products limit 1`
    return load()
  })
  expect(output).toContain('База занята')
  expect(output).toContain('Ничего не изменено')
  expect(code).toBe(1)
  expect(await saved()).toEqual(before)
}, 20_000)

it('связь прервалась во время сохранения: команда не обещает, что ничего не изменено', async () => {
  const { hostname, port } = new URL(migrationsUrl)
  let loaded = false
  const proxy = createServer((client) => {
    const server = connect(Number(port), hostname)
    client.on('error', () => {})
    server.on('error', () => {})
    server.on('data', (chunk) => { if (!client.destroyed) client.write(chunk) })
    client.on('data', (chunk) => {
      server.write(chunk)
      const sent = chunk.toString('latin1')
      // Первый commit закрывает подсчёт введённых людьми строк, нужен следующий, после записи данных.
      loaded ||= sent.includes('production.imported')
      if (loaded && /commit/i.test(sent)) client.destroy()
    })
    client.on('close', () => server.end())
  })
  await new Promise<void>((ready) => proxy.listen(0, '127.0.0.1', ready))
  const url = new URL(migrationsUrl)
  url.host = `127.0.0.1:${(proxy.address() as AddressInfo).port}`
  const { code, output } = await load({ url: url.href })
  proxy.close()
  expect(output).toContain('неизвестно')
  // База успела сохранить: обещание «ничего не изменено» было бы ложью.
  expect(await amount()).toBe(18)
  expect(output).not.toContain('Ничего не изменено')
  expect(code).toBe(1)
})

it('перед загрузкой видно, какая база изменится', async () => {
  const { output } = await load()
  expect(output).toContain(`База: ${new URL(migrationsUrl).hostname}`)
  expect(output).toContain('из переменной MIGRATIONS_DATABASE_URL')
  expect(output).not.toContain('postgres:postgres')
})

it('строку подключения не ввели', async () => {
  const { code, output } = await load({ url: null })
  expect(output).toContain('Строка подключения не введена')
  expect(output).not.toContain('Код ошибки')
  expect(code).toBe(1)
})

it('путь с пробелами без кавычек: подсказка про кавычки', async () => {
  const { output } = await run(['--jenis', 'JENIS', 'BARANG.xlsx', '--mesin-lem', lem], { url: null })
  expect(output).toContain('кавычки')
})
