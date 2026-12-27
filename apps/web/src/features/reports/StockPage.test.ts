import type { Stock } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { TODAY } from '../../../test/days.ts'
import { totals } from '../../../test/reports.ts'
import { button, click, failure, json, openSite } from '../../../test/site.ts'

type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
type Item = Stock['items'][number]
const PATH = '/reports?period=month&view=stock'
/** Запрос склада: вид по умолчанию плюс изменения. */
const asks = (query = 'show=all') => `GET /v1/reports/stock?date=${TODAY}&${query}`
let next = 1
const item = (name: string, change: Partial<Item> = {}): Item => ({
  id: `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`, kind: 'raw', line: null, name, unit: 'kg', kg_per_pack: null, size_code: null, status: 'active',
  closing: '20', kg: '20', per_day: '10', cover_days: 2, history_from: null, last_move: '2026-03-09', last_count: '2026-03-01', ...change,
})
const stock = (items: Item[], change: Partial<Stock> = {}): Stock => ({ date: TODAY, items, total: items.length, kg: '20', page: 1, pages: 1, ...change })
const open = (api: Api = {}, { path = PATH, width = 1280 } = {}) => openSite({ path, width, api: { [asks()]: () => json(stock([item('BIJI')])), ...api } })
const main = () => document.querySelector('main')!.textContent!.replace(/\s+/g, ' ')
const link = (text: string) => [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find((element) => element.textContent!.includes(text))!
const chip = (text: string) => [...document.querySelectorAll<HTMLElement>('main .v-chip')].find((element) => element.textContent!.includes(text))!
afterEach(() => { vi.useRealTimers() })

it.each([1280, 390])('дата среза, остаток, расход, последнее движение и запас (ширина %i)', async (width) => {
  await open({
    [asks()]: () => json(stock([
      item('BIJI'), item('SEDIKIT', { closing: '5', cover_days: 0 }), item('MINUS', { closing: '-5', cover_days: null }), item('DIAM', { per_day: '0', cover_days: null, last_move: null }),
      item('KEMASAN', { kind: 'finished', unit: 'pack', kg_per_pack: '2.5', closing: '4', kg: '10', per_day: null, cover_days: null }), item('LAMA', { status: 'hidden', per_day: null, cover_days: null }),
    ])),
  }, { width })
  for (const part of ['Stock on Mar 10, 2026', '6 items', '20 kg', '10 kg', 'Mar 9, 2026', '2 days', '< 1 day', 'Short by 5 kg', 'No use in 30 days', '4 packs', 'Hidden', 'not purchase norms']) expect(main()).toContain(part)
  expect(main()).not.toContain('-1 day')
  if (width < 960) {
    expect(main()).not.toContain('2.5 kg per pack')
    const details = document.querySelector<HTMLElement>('main [aria-label="Details: KEMASAN"]')!
    await click(details)
    expect(details.getAttribute('aria-expanded')).toBe('true')
  }
  for (const part of ['2.5 kg per pack', 'Finished goods']) expect(main()).toContain(part)
})

it('быстрый отбор и раздел записаны в адресе, начинают с первой страницы, сброс возвращает всё', async () => {
  const site = await open({
    [asks('show=all&page=2')]: () => json(stock([item('AKHIR')], { total: 51, page: 2, pages: 2 })),
    [asks('show=low')]: () => json(stock([item('BIJI')])), [asks('show=low&part=raw')]: () => json(stock([], { kg: '0' })),
  }, { path: `${PATH}&page=2` })
  expect(main()).toContain('AKHIR')
  await click(chip('less than 7 days'))
  expect(site.path()).toBe(`${PATH}&show=low`)
  await site.router.replace(`${PATH}&show=low&part=raw`)
  await flushPromises()
  expect(main()).toContain('Nothing matches')
  await click(button('Reset'))
  expect(site.path()).toBe(PATH)
  expect(main()).toContain('BIJI')
})

it('поиск ждёт конца ввода и спрашивает сервер один раз', async () => {
  const site = await open({ [asks('show=all&q=10%20x')]: () => json(stock([item('10X20', { kind: 'lem', size_code: '108' })])) })
  vi.useFakeTimers()
  const input = document.querySelector<HTMLInputElement>('main input[type=text][maxlength]')!
  for (const text of ['1', '10', '10 x']) {
    input.value = text
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(100)
  }
  await vi.advanceTimersByTimeAsync(400)
  vi.useRealTimers()
  await flushPromises()
  expect(site.calls.filter(({ path }) => path.includes('/stock')).length).toBe(2)
  expect(main()).toContain('10X20')
})

it('название ведёт к движению в периоде, а более раннее — в отчёт за точный день', async () => {
  const [now, before, counted, never] = [item('KINI'), item('DULU', { last_move: '2026-01-15' }), item('HITUNG', { last_move: null, last_count: '2025-12-31' }), item('TAK ADA', { last_move: null, last_count: null })]
  await open({ [asks()]: () => json(stock([now, before, counted, never])) })
  expect(link('KINI').getAttribute('href')).toBe(`/reports?period=month&view=tables&mode=days&section=jenis&product=${now.id}&month=2026-03&measure=closing`)
  expect(link('DULU').getAttribute('href')).toBe(`/reports?date=2026-01-15&view=stock&product=${before.id}`)
  expect(link('HITUNG').getAttribute('href')).toBe(`/reports?date=2025-12-31&view=stock&product=${counted.id}`)
  expect(link('TAK ADA')).toBeUndefined()
})

it('с обзора: остаток, запас сырья и блок проверки ведут на склад с тем же отбором', async () => {
  const site = await open({
    [`GET /v1/reports/review?from=2026-03-01&to=${TODAY}`]: () => json({ from: '2026-03-01', to: TODAY, low: 1, days: [], changes: 0 }),
    [asks('show=low')]: () => json(stock([item('BIJI')])),
  }, { path: '/reports?period=month' })
  expect(link('View all').getAttribute('href')).toBe(`${PATH}&part=raw&sort=cover`)
  const cards = [...document.querySelectorAll<HTMLAnchorElement>('main a[aria-label^="Closing balance"]')].map((element) => element.getAttribute('href'))
  expect(cards).toEqual([`${PATH}&part=finished`, `${PATH}&part=lem_sale`])
  await click(link('1 raw material'))
  expect(site.path()).toBe(`${PATH}&show=low`)
  // Настройки склада не попадают в адреса других вкладок.
  await click([...document.querySelectorAll<HTMLElement>('[role=tab]')].find((tab) => tab.textContent!.includes('Overview'))!)
  expect(site.path()).toBe('/reports?period=month')
})

it('ошибка отчёта склад не закрывает; ошибка склада видна и повторяется', async () => {
  const site = await open({ [`GET /v1/reports/totals?from=2026-03-01&to=${TODAY}`]: () => failure('INTERNAL_ERROR', 500), [asks()]: () => failure('INTERNAL_ERROR', 500) })
  site.handlers[asks()] = () => json(stock([item('BIJI')]))
  await click(button('Try again'))
  expect(main()).toContain('BIJI')
  site.handlers[`GET /v1/reports/totals?from=2026-03-01&to=${TODAY}`] = () => json(totals())
})

it('при смене страницы фокус остаётся на переключателе страниц', async () => {
  await open({ [asks()]: () => json(stock([item('AWAL')], { total: 51, pages: 2 })), [asks('show=all&page=2')]: () => json(stock([item('AKHIR')], { total: 51, page: 2, pages: 2 })) })
  const second = document.querySelector<HTMLElement>('.v-pagination [aria-label="Go to page 2"]')!
  second.focus()
  await click(second)
  expect(main()).toContain('AKHIR')
  expect(document.activeElement).not.toBe(document.body)
})
