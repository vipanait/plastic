import type { ComparisonReport, TotalsReport } from '@plastic/contracts'
import ExcelJS from 'exceljs'
import { flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { TODAY, type } from '../../../test/days.ts'
import { dayReport, product, totals } from '../../../test/reports.ts'
import { budi, button, click, failure, json, openSite, text } from '../../../test/site.ts'

type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const biji = product('BIJI')
const pack = product('BUNGKUS', { kind: 'finished', line: 'flexible', unit: 'pack', kg_per_pack: '2.5' })
const MARCH = 'from=2026-03-01&to=2026-03-10'
const report = totals({
  products: [biji, pack], reasons: [{ reason: 'remelt', kg: '2' }], size_codes: [{ code: '103', closing: '45.5' }], all_size_codes: [{ code: '93', closing: '0' }, { code: '103', closing: '45.5' }],
  processing: [{ line: 'flexible', taken: '40', produced: '30', loss: '10', percent: '25' }],
  lem: { produced: '1500.5', sold: '20', to_pp_pack: '25', longsong_pp: '6', out_other: '10', closing: '45.5' },
  tables: {
    ...totals().tables, sales: { items: [{ product_id: pack.id, qty: '4', kg: '10' }], kg: '10' }, out_other: { items: [{ product_id: biji.id, qty: '2', kg: '2' }], kg: '2' },
  },
  counts: [
    { product_id: pack.id, date: '2026-03-01', expected: null, qty: '10', difference: null, note: null },
    { product_id: biji.id, date: '2026-03-03', expected: '120', qty: '115', difference: '-5', note: 'Gudang' },
  ],
})
const flow = (produced: string, sold: string) => ({ produced, sold })
const charts: TotalsReport['charts'] = {
  step: 'week', weekly: null,
  parts: [
    { from: '2026-03-01', to: '2026-03-07', finished: flow('25', '10'), lem: flow('1500.5', '20'), losses: [{ line: 'flexible', percent: '25' }] },
    { from: '2026-03-08', to: '2026-03-10', finished: flow('5', '0'), lem: flow('0', '0'), losses: [{ line: 'flexible', percent: null }] },
  ],
  summary: { finished: { ...flow('30', '10'), closing: '2000' }, lem: { ...flow('1500.5', '20'), closing: '45.5' }, loss: { kg: '10', percent: '25' } },
  stock: [{ product_id: biji.id, name: 'BIJI', line: null, unit: 'kg', closing: '107', days: 89 }],
}
const jenis = {
  from: '2026-03-01', to: TODAY,
  products: [{ ...biji, opening: '130', days: [{ date: '2026-03-02', in: '20', out: '30.5', closing: '119.5' }] }, { ...pack, opening: '4', days: [] }],
}
const open = (options: { api?: Api; path?: string; width?: number } = {}) =>
  openSite({
    path: options.path ?? '/reports?period=month', width: options.width ?? 1280,
    api: {
      [`GET /v1/reports/totals?${MARCH}`]: () => json(report),
      [`GET /v1/reports/days?${MARCH}&section=jenis`]: () => json(jenis),
      [`GET /v1/reports/days?${MARCH}&section=lem`]: () => json({ ...jenis, products: [] }),
      ...options.api,
    },
  })
const TABLES = '/reports?period=month&view=tables'
const main = () => document.querySelector('main')!.textContent!.replace(/\s+/g, ' ')
const cells = (name: string) => [...document.querySelectorAll('.v-data-table tbody tr')].map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent!.trim())).find((row) => row[0] === name)
const panel = (name: string) => [...document.querySelectorAll<HTMLElement>('.v-expansion-panel-title')].find((item) => item.textContent!.trim().startsWith(name))!
const dateField = (index: number) => document.querySelectorAll<HTMLInputElement>('.v-dialog input[type="date"]')[index]!

it.each([1280, 390])('главная администратора — обзор текущего месяца: числа, два графика, сырьё (ширина %i)', async (width) => {
  const site = await open({ width, path: '/', api: { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts }) } })
  expect(site.path()).toBe('/reports')
  for (const part of ['Produced30 kgFinished goodsMesin Lem1,501 kg', 'Sold10 kgFinished goodsMesin Lem20 kg', 'Processing losses25%PercentageLoss10 kg', 'Closing balance2,000 kgFinished goodsMesin Lem46 kg']) expect(main()).toContain(part)
  if (width === 390) {
    expect(main()).not.toContain('DateProductionSales')
    for (const name of ['Production and sales', 'Processing losses, %']) await click(panel(name))
  }
  // В jsdom рисовать нельзя, поэтому графики показаны таблицами с теми же числами.
  const [flows, losses] = ['DateProductionSalesMar 1 – 7, 2026 (7 days)2510Mar 8 – 10, 2026 (3 days)*50', 'DateFlexibleMar 1 – 7, 2026 (7 days)25Mar 8 – 10, 2026 (3 days)*'].map((part) => main().replace(/\s–\s/g, ' – ').indexOf(part))
  expect(flows).toBeGreaterThan(0)
  expect(losses).toBeGreaterThan(flows!)
  expect(document.querySelectorAll('main .v-table thead')).toHaveLength(2)
  await click(button('Mesin Lem'))
  expect(main()).toContain('(7 days)1,500.520')
  expect(main()).toContain('* Incomplete week or month.')
  expect(main()).toContain('BIJI107 kg89 days')
  // Подробные таблицы — на своей вкладке.
  for (const part of ['Purchases', 'Balance corrections', 'Balances by size code']) expect(main()).not.toContain(part)
})

const stockRow = (name: string, closing: string, days: number, unit: 'kg' | 'pack' = 'kg') => ({ product_id: product(name).id, name, unit, closing, days })
it('сырьё: три самых срочных, минус и «меньше дня» словами, остальное на складе', async () => {
  const stock = [stockRow('MINUS', '-5', -2), stockRow('ZERO', '0', 0), stockRow('CRUMBS', '3', 0), stockRow('BAGS', '7', 12, 'pack'), stockRow('PLENTY', '9000', 1500)]
  await open({ api: { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts: { ...charts, stock } }) } })
  for (const part of ['MINUSShort by 5 kg', 'ZEROOut of stock', 'CRUMBS3 kg< 1 day']) expect(main()).toContain(part)
  expect(main()).not.toContain('BAGS')
  expect(main()).not.toContain('-2')
  expect(link('View all')[0]!.getAttribute('href')).toBe('/reports?period=month&view=stock&part=raw&sort=cover')
})

const link = (name: string) => [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].filter((item) => (item.getAttribute('aria-label') ?? item.textContent!).replace(/[\s\u2009]+/g, ' ').trim().startsWith(name))
const details = (metric: string, group: string, items: object[], kg: string) => ({
  [`GET /v1/reports/details?${MARCH}&metric=${metric}&group=${group}`]: () => json({ from: '2026-03-01', to: TODAY, metric, group, items, kg }),
})
it('каждое главное число ведёт к своим позициям, позиция — к таблице по дням нужного месяца', async () => {
  const site = await open({
    api: {
      [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts }),
      ...details('produced', 'finished', [{ ...pack, last_in: '2026-03-02', last_date: '2026-03-09', qty: '12', kg: '30' }], '30'),
    },
  })
  await click(link('Produced, Finished goods: 30 kg')[0]!)
  expect(site.path()).toBe(`${TABLES}&detail=produced`)
  expect(main()).toContain('NameQuantityKgBUNGKUS12 packs30Total30')
  const [item] = link('BUNGKUS')
  expect(item!.getAttribute('href')).toBe(`${TABLES}&mode=days&section=jenis&product=${pack.id}&month=2026-03`)
  await click(button('Remove the filter'))
  expect(site.path()).toBe(TABLES)
  await click(button('Overview'))
  expect(link('Closing balance, Mesin Lem: 46 kg')[0]!.getAttribute('href')).toBe('/reports?period=month&view=stock&part=lem_sale')
  expect(link('Sold, Finished goods')[0]!.getAttribute('href')).toBe(`${TABLES}&section=sales`)
  for (const part of ['Percentage: 25%', 'Loss: 10 kg']) expect(link(`Processing losses, ${part}`)[0]!.getAttribute('href')).toBe(`${TABLES}&section=processing`)
})

it('расшифровка не загрузилась: таблицы на месте, повтор свой', async () => {
  const path = `GET /v1/reports/details?${MARCH}&metric=closing&group=finished`
  const site = await open({ path: `${TABLES}&detail=closing`, api: { [path]: () => failure('INTERNAL_ERROR', 500) } })
  expect(panel('Sales')).toBeTruthy()
  site.handlers[path] = () => json({ from: '2026-03-01', to: TODAY, metric: 'closing', group: 'finished', items: [{ ...pack, qty: '4', kg: '10' }], kg: '10' })
  await click(button('Try again'))
  expect(main()).toContain('BUNGKUS4 packs10Total10')
})

it('отрезок графика открывает свой период, а отрезок во весь период — подробности', async () => {
  await open({ api: { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts }) } })
  expect(link('Mar 1 – 7, 2026')[0]!.getAttribute('href')).toBe('/reports?period=range&from=2026-03-01&to=2026-03-07')
  const day = { ...charts, step: 'day' as const, parts: [{ ...charts.parts[0]!, from: '2026-03-05', to: '2026-03-05' }] }
  await open({
    path: '/reports?period=range&from=2026-03-05&to=2026-03-05',
    api: { 'GET /v1/reports/totals?from=2026-03-05&to=2026-03-05': () => json({ ...report, from: '2026-03-05', to: '2026-03-05', charts: day }) },
  })
  const same = link('Mar 5, 2026').map((item) => item.getAttribute('href'))
  expect(same.slice(-2)).toEqual(['detail=produced', 'section=processing'].map((part) => `/reports?period=range&from=2026-03-05&to=2026-03-05&view=tables&${part}`))
})

it('месяц по дням: на телефоне его можно смотреть неделями без нового запроса', async () => {
  const daily = { ...charts, step: 'day' as const, parts: [{ ...charts.parts[0]!, to: '2026-03-01' }], weekly: charts.parts }
  const api = { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts: daily }) }
  await open({ api })
  expect([...document.querySelectorAll('main button')].some((item) => item.textContent!.trim() === 'Weeks')).toBe(false)
  const phone = await open({ api, width: 390 })
  const root = phone.page.element as HTMLElement
  await click([...root.querySelectorAll<HTMLElement>('.v-expansion-panel-title')][0]!)
  expect(root.textContent).toContain('Mar 1, 2026')
  await click(button('Weeks', root))
  expect(phone.path()).toBe('/reports?period=month&step=week')
  expect(root.textContent!.replace(/[\s\u2009]+/g, ' ')).toContain('Mar 1 – 7, 2026 (7 days)')
  expect(phone.calls.filter((call) => call.path.includes('reports/totals'))).toHaveLength(1)
})

it('таблица по дням из ссылки: одна позиция, устаревшую можно сбросить', async () => {
  const site = await open({ path: `${TABLES}&mode=days&product=${biji.id}` })
  expect(main()).toContain('Item: BIJI')
  expect(cells('BUNGKUS')).toBeUndefined()
  expect(link('Open Mar 2, 2026')[0]!.getAttribute('href')).toBe(`/reports?date=2026-03-02&view=tables&mode=days&product=${biji.id}`)
  await click(button('Remove the filter'))
  expect(cells('BUNGKUS')).toBeDefined()
  await site.router.push(`${TABLES}&mode=days&product=00000000-0000-4000-8000-999999999999`)
  await flushPromises()
  expect(main()).toContain('This item has no data in this period')
  await click(button('Remove the filter'))
  expect(cells('BIJI')).toBeDefined()
})

it('к таблице из ссылки экран прокручивается один раз: смена периода её не раскрывает и не прыгает', async () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
  const site = await open({ path: `${TABLES}&section=sales`, api: { 'GET /v1/reports/totals?from=2026-02-01&to=2026-02-28': () => json({ ...report, from: '2026-02-01', to: '2026-02-28' }) } })
  expect(scroll).toHaveBeenCalledTimes(1)
  expect(panel('Sales').getAttribute('aria-expanded')).toBe('true')
  await click(panel('Sales'))
  await click(button('Previous period'))
  expect(site.path()).toBe('/reports?period=month&date=2026-02-28&view=tables&section=sales')
  expect(panel('Sales').getAttribute('aria-expanded')).toBe('false')
  expect(scroll).toHaveBeenCalledTimes(1)
  // Новый переход по карточке снова ведёт к таблице.
  await click(button('Overview'))
  await click(link('Sold, Finished goods')[0]!)
  expect(scroll).toHaveBeenCalledTimes(2)
  scroll.mockRestore()
})

it('ссылка позиции ведёт в месяц показанного числа, а у пересчёта — в его месяц', async () => {
  const from = '2026-01-10'
  const sold = { ...pack, last_in: '2026-01-20', last_out: '2026-02-05', last_date: '2026-03-09' }
  const name = `GET /v1/reports/totals?from=${from}&to=${TODAY}`
  await open({
    path: `/reports?period=range&from=${from}&to=${TODAY}&view=tables&section=sales`,
    api: { [name]: () => json({ ...report, from, products: [{ ...biji, last_date: '2026-03-09' }, sold], counts: [{ ...report.counts[1]!, date: '2026-01-15' }] }) },
  })
  expect(link('BUNGKUS')[0]!.getAttribute('href')).toMatch(/month=2026-02&measure=out/)
  expect(link('BIJI').at(-1)!.getAttribute('href')).toContain('month=2026-01')
})

it('фильтр позиции не остаётся там, где его не видно', async () => {
  const site = await open({ path: TABLES, api: { 'GET /v1/reports/day?date=2026-03-03': () => json(dayReport([], { date: '2026-03-03' })) } })
  await click(link('Mar 3, 2026')[0]!)
  expect(site.path()).toBe(`/reports?date=2026-03-03&view=tables&product=${biji.id}`)
  await click(button('Month'))
  expect(site.path()).toBe('/reports?period=month&date=2026-03-03&view=tables')
})

it('вкладка таблиц не возвращает месяц, которого нет в новом периоде', async () => {
  const days = (from: string, to: string) => ({ [`GET /v1/reports/days?from=${from}&to=${to}&section=jenis`]: () => json({ from, to, products: [] }), [`GET /v1/reports/totals?from=${from}&to=${to}`]: () => json({ ...report, from, to }) })
  const site = await open({
    path: '/reports?period=range&from=2026-01-10&to=2026-03-10&view=tables&mode=days&month=2026-01',
    api: { ...days('2026-01-10', '2026-01-31'), ...days('2026-01-10', TODAY), ...days('2026-03-04', TODAY) },
  })
  await click(button('Overview'))
  await click(button('7 days'))
  await click(button('Tables'))
  expect(site.path()).toBe('/reports?period=week&date=2026-03-10&view=tables&mode=days')
})

const change = (base: string, difference: string, percent: string | null = null) => ({ base, difference, percent })
const comparison = (more: Partial<ComparisonReport> = {}): ComparisonReport => ({
  from: '2026-03-01', to: TODAY, base: { from: '2026-02-01', to: '2026-02-10' }, reason: null,
  changes: {
    finished: { produced: change('1000', '100', '10'), sold: change('0', '10'), closing: change('380', '100'), since: null },
    lem: { produced: change('10', '0', '0'), sold: null, closing: change('5', '-0.3'), since: null }, loss: { base: '5', difference: '-1' },
  }, ...more,
})
const COMPARE = `GET /v1/reports/comparison?${MARCH}&compare=previous&period=month`
const page = (site: Awaited<ReturnType<typeof open>>) => (site.page.element as HTMLElement).textContent!.replace(/\s+/g, ' ').replace(/\s–\s/g, ' – ')

it('без сравнения лишнего запроса нет, а выбор остаётся в адресе', async () => {
  const api = { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts }), [COMPARE]: () => json(comparison()) }
  const site = await open({ api })
  expect(site.calls.some((call) => call.path.includes('comparison'))).toBe(false)
  expect(main()).toContain('No comparison')
  await site.router.push('/reports?period=month&compare=previous')
  await flushPromises()
  const shown = page(site)
  for (const part of ['Mar 1 – 10, 2026 compared with Feb 1 – 10, 2026', 'Finished goods+10.0%', 'Finished goods+10 kg', 'Percentage-1.0 pp', 'Finished goods+100 kg', '1,501 kg0.0%', '20 kgNo data to compare', '46 kg0 kg']) expect(shown).toContain(part)
  expect(shown).not.toContain('differ in length')
  expect(link('Produced, Finished goods: 30 kg. Change: +10.0%')).toHaveLength(1)
  await click(button('Tables'))
  expect(site.path()).toBe(`${TABLES}&compare=previous`)
  await click(button('Previous period'))
  expect(site.path()).toBe('/reports?period=month&date=2026-02-28&view=tables&compare=previous')
})

it('разная длина периодов, начало записей внутри базы и потери без заготовок', async () => {
  const { finished, lem } = comparison().changes!
  const site = await open({
    path: '/reports?period=month&compare=previous',
    api: { [COMPARE]: () => json(comparison({ base: { from: '2026-02-01', to: '2026-02-09' }, changes: { finished: { ...finished, since: '2026-02-05' }, lem, loss: null } })) },
  })
  for (const part of ['The periods differ in length: 10 days and 9 days', 'Finished goods: records start on Feb 5, 2026', 'Percentage–']) expect(page(site)).toContain(part)
})

it('сравнить нельзя — сказано почему; ошибка сравнения отчёту не мешает', async () => {
  const site = await open({ path: '/reports?period=month&compare=previous', api: { [COMPARE]: () => json(comparison({ base: null, reason: 'overlap', changes: null })) } })
  expect(page(site)).toContain('overlap with this period')
  expect(main()).toContain('Produced')
  const broken = await open({ path: '/reports?period=month&compare=previous', api: { [COMPARE]: () => failure('INTERNAL_ERROR', 500), [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, charts }) } })
  expect(page(broken)).toContain('Produced30 kg')
  broken.handlers[COMPARE] = () => json(comparison())
  await click(button('Try again', broken.page.element as HTMLElement))
  expect(page(broken)).toContain('+10.0%')
  expect(broken.calls.filter((call) => call.path.includes('reports/totals'))).toHaveLength(1)
})

it('быстрая смена сравнения: поздний ответ не заменяет нужный', async () => {
  let late!: (response: Response) => void
  const site = await open({
    path: '/reports?period=month&compare=previous',
    api: {
      [COMPARE]: () => new Promise<Response>((resolve) => { late = resolve }),
      [COMPARE.replace('previous', 'year')]: () => json(comparison({ base: { from: '2025-03-01', to: '2025-03-10' } })),
    },
  })
  await site.router.replace('/reports?period=month&compare=year')
  await flushPromises()
  late(json(comparison()))
  await flushPromises()
  expect(page(site)).toContain('Mar 1 – 10, 2025')
  expect(page(site)).not.toContain('Feb 1')
  await site.router.replace('/reports?period=month')
  await flushPromises()
  expect(page(site)).not.toContain('+10.0%')
})

it('под главными числами сказано, как считались упаковки и Mesin Lem', async () => {
  await open()
  expect(main()).toContain('Packs are counted in kg. Mesin Lem: without L and PP sizes.')
})

it.each([
  [1280, ['Download Excel', 'Day', 'Previous period', 'Overview']],
  [390, ['Day', 'Previous period', 'Download Excel', 'Overview']],
] as const)('выгрузка: на компьютере в строке заголовка, на телефоне после выбора даты (ширина %i)', async (width, order) => {
  await open({ width })
  const names = [...document.querySelectorAll('main button')].map((item) => (item.getAttribute('aria-label') ?? item.textContent ?? '').trim())
  expect(names.filter((name) => (order as readonly string[]).includes(name))).toEqual(order)
})

it('таблицы итогов раскрываются и остаются открытыми при смене месяца', async () => {
  const site = await open({ api: { 'GET /v1/reports/totals?from=2026-02-01&to=2026-02-28': () => json({ ...report, from: '2026-02-01', to: '2026-02-28' }) } })
  await click(button('Tables'))
  expect(site.path()).toBe(TABLES)
  for (const name of ['Mesin Lem, kg', 'Processing losses, kg', 'Sales', 'Other out', 'Balances by size code, kg']) await click(panel(name))
  const parts = ['1,500.5', 'BUNGKUS4 packs10100%', 'Reason: Remelted2', '10 (25%)', '10345.5']
  for (const part of [...parts, 'Starting balances entered: 1', 'Mar 3, 2026BIJIKilograms120115-5Gudang']) expect(main()).toContain(part)
  await click(button('Previous period'))
  expect(site.path()).toBe('/reports?period=month&date=2026-02-28&view=tables')
  for (const part of parts) expect(main()).toContain(part)
})

it('переключение вкладок не читает отчёт заново, «Назад» возвращает вкладку', async () => {
  const site = await open()
  await click(button('Tables'))
  await click(button('Overview'))
  await click(button('Tables'))
  expect(site.calls.filter((call) => call.path.includes('reports/totals'))).toHaveLength(1)
  site.router.back()
  await flushPromises()
  expect(main()).toContain('Raw materials in stock')
})

it('ссылка на таблицу раскрывает её, фильтр можно снять', async () => {
  const site = await open({ path: `${TABLES}&section=sales` })
  expect(main()).toContain('BUNGKUS4 packs10100%')
  expect(panel('Sales').getAttribute('aria-expanded')).toBe('true')
  await click(button('Remove the filter'))
  expect(site.path()).toBe(TABLES)
  expect(panel('Sales').getAttribute('aria-expanded')).toBe('false')
})

it('неизвестная вкладка в адресе открывает обзор за тот же период', async () => {
  await open({ path: '/reports?period=week&date=2026-03-08&view=nope', api: empty('2026-03-02', '2026-03-08') })
  expect(main()).toContain('Raw materials in stock')
  expect(main()).toMatch(/Mar 2\s–\s8, 2026/)
})

it('без движения вместо графиков и запаса — слова', async () => {
  await open({ api: { [`GET /v1/reports/totals?${MARCH}`]: () => json(totals()) } })
  expect(main()).toContain('Processing losses–PercentageLoss0 kg')
  expect(main().match(/No data/g)).toHaveLength(2)
  expect(main()).toContain('No raw material was used in production')
  await click(button('Tables'))
  await click(panel('Sales'))
  expect(main()).toContain('No movement in this period')
})

const goods = (count: number, kg: (index: number) => number) => {
  const products = Array.from({ length: count }, (_, index) => product(`GOODS ${index + 1}`, { kind: 'finished' }))
  const items = products.map(({ id }, index) => ({ product_id: id, qty: String(kg(index)), kg: String(kg(index)) }))
  return { ...report, products, counts: [], tables: { ...totals().tables, sales: { items, kg: String(items.reduce((sum, item) => sum + Number(item.kg), 0)) } } }
}
const salesNames = () => [...document.querySelectorAll('main .v-data-table tbody tr')].map((row) => row.querySelector('td')!.textContent!.trim())
const sales = (count: number, kg: (index: number) => number, query = '') =>
  open({ path: `${TABLES}&section=sales${query}`, api: { [`GET /v1/reports/totals?${MARCH}`]: () => json(goods(count, kg)) } })

it('продажи: от больших к меньшим, доля от всех продаж, равные — в порядке формы', async () => {
  await sales(3, (index) => [20, 60, 20][index]!)
  expect(salesNames()).toEqual(['GOODS 2', 'GOODS 1', 'GOODS 3', 'Total'])
  expect(main()).toContain('GOODS 2606060%')
  expect(main()).not.toContain('Top 10')
  await click([...document.querySelectorAll<HTMLElement>('main th')].find((cell) => cell.textContent!.includes('Kg'))!)
  expect(salesNames()).toEqual(['GOODS 1', 'GOODS 3', 'GOODS 2', 'Total'])
})

it('десять самых больших: доля и итог прежние, подписано, что показана часть', async () => {
  const site = await sales(12, (index) => (index < 2 ? 1 : 10))
  expect(salesNames()).toHaveLength(13)
  await click(button('Top 10'))
  expect(site.path()).toBe(`${TABLES}&section=sales&top=10`)
  expect(salesNames()).toEqual([...Array.from({ length: 10 }, (_, index) => `GOODS ${index + 3}`), 'Total for the whole period'])
  expect(main()).toContain('GOODS 310109.8%')
  expect(main()).toContain('Shown: 10 of 12')
  expect(main()).toContain('102')
  await click(button('All'))
  expect(salesNames()).toHaveLength(13)
})

it('коды размеров: сначала ненулевые, нулевые по фильтру, поиск по строке', async () => {
  await open({ path: `${TABLES}&section=size_codes` })
  expect(salesNames()).toEqual(['103'])
  await click(button('All'))
  expect(salesNames()).toEqual(['93', '103'])
  await click(button('Zero'))
  expect(salesNames()).toEqual(['93'])
  await click(button('All'))
  await type(document.querySelector<HTMLInputElement>('input[aria-label="Search by code"]')!, '10')
  expect(salesNames()).toEqual(['103'])
  await type(document.querySelector<HTMLInputElement>('input[aria-label="Search by code"]')!, '7')
  expect(main()).toContain('Nothing matches')
})

it('по дням: приход, расход, остаток и другая таблица', async () => {
  const site = await open({ path: TABLES })
  await click(button('By day'))
  expect(site.path()).toBe(`${TABLES}&mode=days`)
  expect(main().match(/Balance corrections/g)).toHaveLength(1)
  expect(cells('BIJI')).toEqual(['BIJI', '', '20', ...Array(8).fill('')])
  expect(main()).toContain('Balance corrections')
  await click(button('Out'))
  expect(cells('BIJI')![2]).toBe('30.5')
  await click(button('Balance'))
  expect(cells('BIJI')!.slice(0, 5)).toEqual(['BIJI', '130', '130', '119.5', '119.5'])
  expect(cells('BUNGKUS')!.slice(0, 3)).toEqual(['BUNGKUS', '4', '4'])
  await type(document.querySelector<HTMLInputElement>('input[aria-label="Search"]')!, 'bung')
  expect(cells('BIJI')).toBeUndefined()
  await click(button('Mesin Lem'))
  expect(main()).toContain('No data')
})

it('прошлый месяц целиком, вперёд дальше текущего нельзя', async () => {
  const site = await open({ path: TABLES, api: { 'GET /v1/reports/totals?from=2026-02-01&to=2026-02-28': () => json(totals({ from: '2026-02-01', to: '2026-02-28' })) } })
  expect(button('Next period').disabled).toBe(true)
  await click(button('Previous period'))
  expect(site.path()).toBe('/reports?period=month&date=2026-02-28&view=tables')
  expect(main()).not.toContain('Gudang')
  await click(button('Next period'))
  expect(main()).toContain('Gudang')
})

it.each(['2026-13-01', '2027-01-01', 'x'])('неверная дата %s в адресе открывает текущий месяц', async (date) => {
  await open({ path: `/reports?period=month&date=${date}&view=tables` })
  expect(main()).toContain('Gudang')
})

const empty = (from: string, to: string) => ({ [`GET /v1/reports/totals?from=${from}&to=${to}`]: () => json(totals({ from, to, charts: { ...charts, summary: { ...charts.summary, loss: { kg: '77', percent: null } } } })) })

it.each([1280, 390])('переключение периода: день, 7 дней, месяц и любые даты (ширина %i)', async (width) => {
  const site = await open({
    width,
    path: '/reports?date=2026-03-08',
    api: {
      'GET /v1/reports/day?date=2026-03-08': () => json(dayReport([], { date: '2026-03-08' })),
      ...empty('2026-03-02', '2026-03-08'), ...empty('2026-02-23', '2026-03-01'), ...empty('2026-02-20', '2026-03-01'),
    },
  })
  expect(button('Download Excel').disabled).toBe(false)
  await click(button('7 days'))
  expect(button('Download Excel').disabled).toBe(false)
  expect(site.path()).toBe('/reports?period=week&date=2026-03-08')
  expect(main()).toMatch(/Mar 2\s–\s8, 2026/)
  expect(main()).toContain('77')
  expect(document.querySelector('nav [aria-current="page"]')!.textContent).toContain('Report')
  await click(button('Previous period'))
  expect(main()).toMatch(/Feb 23\s–\sMar 1, 2026/)
  await click(button('Period'))
  expect(site.path()).toBe('/reports?period=range&from=2026-02-23&to=2026-03-01')
  const [from, to] = document.querySelectorAll<HTMLInputElement>('main input[type="date"]')
  await type(from!, '2026-02-20')
  expect(site.path()).toBe('/reports?period=range&from=2026-02-20&to=2026-03-01')
  await type(to!, '2026-02-01')
  expect(main()).toContain('Choose a period of up to 366 days')
  expect(main()).not.toContain('77')
  expect(button('Download Excel').disabled).toBe(true)
  await type(to!, '2026-03-01')
  expect(button('Download Excel').disabled).toBe(false)
  await click(button('Month'))
  expect(site.path()).toBe('/reports?period=month&date=2026-03-01')
  expect(main()).toContain('Raw materials in stock')
  expect(button('Download Excel').disabled).toBe(false)
  site.router.back()
  await flushPromises()
  expect(site.path()).toBe('/reports?period=range&from=2026-02-20&to=2026-03-01')
  expect(main()).toContain('77')
})

it('длинный период по дням открывается по месяцам, начиная с последнего', async () => {
  const part = (from: string, to: string, value: string) => ({
    [`GET /v1/reports/days?from=${from}&to=${to}&section=jenis`]: () => json({ from, to, products: [{ ...biji, opening: '1', days: [{ date: to, in: value, out: '0', closing: value }] }] }),
  })
  const site = await open({
    path: '/reports?period=range&from=2026-01-20&to=2026-03-10&view=tables',
    api: { ...empty('2026-01-20', '2026-03-10'), ...part('2026-03-01', '2026-03-10', '301'), ...part('2026-01-20', '2026-01-31', '101') },
  })
  await click(button('By day'))
  expect(cells('BIJI')!.at(-1)).toBe('301')
  document.querySelector<HTMLElement>('main .v-select .v-field')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await flushPromises()
  await click([...document.querySelectorAll<HTMLElement>('.v-overlay .v-list-item')].find((item) => item.textContent!.includes('January 2026'))!)
  expect(cells('BIJI')!.at(-1)).toBe('101')
  expect(site.calls.filter((call) => call.path.includes('reports/totals'))).toHaveLength(1)
})

it('таблица за 7 дней на стыке месяцев называет месяц', async () => {
  await open({
    path: '/reports?period=week&date=2026-03-03&view=tables',
    api: { ...empty('2026-02-25', '2026-03-03'), 'GET /v1/reports/days?from=2026-02-25&to=2026-03-03&section=jenis': () => json({ from: '2026-02-25', to: '2026-03-03', products: [] }) },
  })
  await click(button('By day'))
  expect([...document.querySelectorAll('.v-data-table th')].map((cell) => cell.textContent!.trim())).toEqual(['Name', 'Feb 25', 'Feb 26', 'Feb 27', 'Feb 28', 'Mar 1', 'Mar 2', 'Mar 3'])
})

it('ошибка загрузки и повтор', async () => {
  const site = await open({ path: TABLES, api: { [`GET /v1/reports/totals?${MARCH}`]: () => failure('INTERNAL_ERROR', 500) } })
  expect(main()).not.toContain('No movement')
  site.handlers[`GET /v1/reports/totals?${MARCH}`] = () => json(report)
  await click(button('Try again'))
  expect(main()).toContain('Gudang')
})

it('работник отчёт не видит', async () => {
  expect((await open({ api: { 'GET /v1/me': () => json(budi) } })).path()).toBe('/days')
})

it('скачивается файл за выбранный период', async () => {
  const saved: { name: string; blob: Blob }[] = []
  let blob: Blob
  URL.createObjectURL = (value) => { blob = value as Blob; return 'blob:x' }
  URL.revokeObjectURL = () => {}
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, blob }) })
  const period = 'from=2026-02-28&to=2026-03-02'
  await open({
    api: {
      [`GET /v1/reports/totals?${period}`]: () => json(report),
      ...Object.fromEntries(['from=2026-02-28&to=2026-02-28', 'from=2026-03-01&to=2026-03-02'].flatMap((part) => ['jenis', 'lem', 'roll'].map((section) =>
        [`GET /v1/reports/days?${part}&section=${section}`, () => json({ from: part.slice(5, 15), to: part.slice(19), products: [] })]))),
    },
  })
  await click(button('Download Excel'))
  expect(text()).toContain('The file always has the full report')
  expect([dateField(0).value, dateField(1).value]).toEqual(['2026-03-01', TODAY])
  await type(dateField(1), '2026-03-11')
  expect(button('Download').disabled).toBe(true)
  await type(dateField(0), '2026-02-28')
  await type(dateField(1), '2026-03-02')
  clicked.mockClear()
  document.querySelector<HTMLFormElement>('#export-form')!.requestSubmit()
  await vi.waitFor(() => expect(saved).toHaveLength(1), 5000)
  await flushPromises()
  expect(saved[0]!.name).toBe('TSA 2026-02-28 - 2026-03-02.xlsx')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.readAsArrayBuffer(saved[0]!.blob)
  }))
  expect(book.worksheets).toHaveLength(6)
  expect(document.querySelector('#export-form')).toBeNull()
  clicked.mockRestore()
})

it.each([1280, 390])('после отмены выгрузки фокус возвращается на её кнопку (ширина %i)', async (width) => {
  await open({ width })
  button('Download Excel').focus()
  await click(button('Download Excel'))
  dateField(0).focus()
  await click(button('Cancel'))
  expect(document.activeElement).toBe(button('Download Excel'))
})

it('нет сети при выгрузке: диалог остаётся с причиной', async () => {
  await open({ path: '/reports?period=day', api: { 'GET /v1/reports/day?date=2026-03-10': () => json(dayReport([])), [`GET /v1/reports/totals?from=${TODAY}&to=${TODAY}`]: () => Promise.reject(new TypeError('offline')) } })
  await click(button('Download Excel'))
  expect(dateField(0).value).toBe(TODAY)
  document.querySelector<HTMLFormElement>('#export-form')!.requestSubmit()
  await flushPromises()
  expect(text()).toContain('Cannot reach the server')
})

it('таблица Roll PP: коды, сырьё и отходы; позиция ведёт в свою таблицу по дням', async () => {
  const ppf = product('BIJI PPF', { line: 'pp', unit: 'pack', kg_per_pack: '25', last_in: '2026-03-05' })
  const flow = { produced: '1200.5', used: '900', out_other: '50', closing: '250.5' }
  await open({
    path: `${TABLES}&section=roll`,
    api: { [`GET /v1/reports/totals?${MARCH}`]: () => json({ ...report, products: [...report.products, ppf], roll: { ...flow, codes: [{ code: 'R3', ...flow }], items: [{ product_id: ppf.id, in: '8', out: '2', closing: '6' }] } }) },
  })
  const cells = [...document.querySelectorAll<HTMLElement>('#table-roll tr')].map((line) => [...line.children].map((cell) => cell.textContent!.trim()))
  expect(cells).toEqual([
    ['Size code', 'Produced, kg', 'To gluing machine, kg', 'Other out, kg', 'Balance, kg'], ['R3', '1,200.5', '900', '50', '250.5'], ['Total', '1,200.5', '900', '50', '250.5'],
    ['PP materials, printed rolls and waste', 'In', 'Out', 'Balance'], ['BIJI PPF', '8 packs', '2 packs', '6 packs'],
  ])
  expect(document.querySelector('#table-roll a')!.getAttribute('href')).toContain('mode=days&section=roll')
})
