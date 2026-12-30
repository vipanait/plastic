import { flushPromises } from '@vue/test-utils'
import type { Product } from '@plastic/contracts'
import { expect, it } from 'vitest'
import { day, listed, TODAY, type } from '../../../test/days.ts'
import { dayReport, row } from '../../../test/reports.ts'
import { budi, button, click, dewi, failure, json, openSite, text } from '../../../test/site.ts'

type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const biji = row('BIJI', { opening: '100', in: '1500.5', returned: '5', out: '30', out_other: '2', out_reason: 'remelt', expected: '1570.5', count: '1560', closing: '1560' })
const roll = row('ROLL', { kind: 'semi', line: 'flexible', in: '60', closing: '60', expected: '60' })
const old = row('OLD', { kind: 'waste', status: 'hidden', in: '7', out: '7' })
const report = dayReport([biji, roll, old], {
  updated_at: '2026-03-10T07:20:00.000Z', updated_by: 'Budi Santoso', processing: [{ line: 'flexible', taken: '40', produced: '30', loss: '10', percent: '25' }],
})
const listedProduct = ({ id, name, kind, line, status }: typeof biji): Product =>
  ({ id, name, kind, line, status, unit: 'kg', kg_per_pack: null, size_code: null, is_pp_pack: false, has_entries: true, version: 1 })
const COUNT = `/v1/stock-counts?product_id=${biji.id}&date=${TODAY}`
const count = { id: '99999999-9999-4999-8999-999999999999', qty: '1560', note: 'Gudang', source: 'person', version: 3 }
const open = (options: { api?: Api; width?: number; path?: string } = {}) =>
  openSite({
    path: options.path ?? '/reports?period=day', width: options.width ?? 1280,
    api: {
      'GET /v1/reports/day?date=2026-03-10': () => json(report),
      'GET /v1/products': () => json({ products: [biji, roll, old].map(listedProduct) }),
      [`GET ${COUNT}`]: () => json({ expected: '1570.5', count }),
      ...options.api,
    },
  })
const field = (label: string) => document.querySelector<HTMLInputElement>(`.v-dialog input[aria-label="${label}"], .v-dialog input[type="${label}"]`)!
const sent = (site: Awaited<ReturnType<typeof open>>) => site.calls.filter((call) => call.method !== 'GET').map(({ method, path, body }) => ({ method, path, body }))

it.each([1280, 390])('отчёт за сегодня (ширина %i)', async (width) => {
  await open({ width })
  const page = text().replace(/\s+/g, ' ')
  expect(page).toContain(width === 390 ? 'Mar 10, 2026' : 'Tuesday, March 10, 2026')
  expect(page).toContain('Last changed by Budi Santoso')
  for (const part of ['BIJI', '1,500.5', 'Returned by buyers: 5', 'Other out: 2, Remelted', 'Stock count: 1,560, calculated 1,570.5, difference -10.5', 'Hidden', '10 (25%)']) {
    expect(page).toContain(part)
  }
  expect(page.lastIndexOf('Raw material')).toBeLessThan(page.lastIndexOf('Semi-finished'))
})

it('день одной позиции: только она и её история, фильтр можно снять', async () => {
  const site = await open({ path: `/reports?date=2026-03-10&product=${biji.id}`, api: { [`GET /v1/days/2026-03-10/history?product_id=${biji.id}`]: () => json({ changes: [], counts: [], imported: false }) } })
  expect(text()).toContain('Item: BIJI')
  expect(text()).not.toContain('ROLL')
  await click(button('History'))
  expect(text()).toContain('No changes yet')
  await click(button('Done'))
  await click(button('Remove the filter'))
  expect(site.path()).toBe('/reports?date=2026-03-10')
  expect(text()).toContain('ROLL')
})

it('из формы дня возвращаемся к тем же вкладке и фильтру', async () => {
  const view = `view=tables&mode=days&product=${biji.id}`
  const site = await open({ path: `/reports?date=2026-03-10&${view}`, api: { 'GET /v1/days/2026-03-10': () => failure('INTERNAL_ERROR', 500) } })
  await click(document.querySelector<HTMLElement>('main a[href^="/days/2026-03-10"]')!)
  expect(site.path()).toBe(`/days/2026-03-10?from=report&${view}`)
  await click(document.querySelector<HTMLElement>('main [aria-label="Back to the list"]')!)
  expect(site.path()).toBe(`/reports?date=2026-03-10&${view}`)
})

it('работник на отчёт не попадает', async () => {
  const site = await openSite({ path: '/reports', api: { 'GET /v1/me': () => json(budi) } })
  expect(site.path()).toBe('/days')
})

it('пустой день, соседние дни и календарь', async () => {
  const site = await open({
    api: {
      'GET /v1/reports/day?date=2026-03-10': () => json(dayReport([])),
      'GET /v1/reports/day?date=2026-03-09': () => json(dayReport([biji], { date: '2026-03-09' })),
      'GET /v1/reports/day?date=2026-03-05': () => json(dayReport([], { date: '2026-03-05' })),
      'GET /v1/days?from=2026-03-01&to=2026-03-10': () => json({ today: TODAY, first_open: null, days: [listed('2026-03-05', 'full')] }),
    },
  })
  expect(text()).toContain('No data for this day')
  expect(button('Next period').disabled).toBe(true)
  await click(button('Previous period'))
  expect(site.path()).toBe('/reports?date=2026-03-09')
  expect(text()).toContain('BIJI')
  await click(button('Monday, March 9, 2026'))
  await click(document.querySelector<HTMLElement>('[data-v-date="2026-03-05"]')!)
  expect(site.path()).toBe('/reports?date=2026-03-05')
})

it('из отчёта в форму дня и обратно', async () => {
  const site = await open({
    path: '/reports?date=2026-03-09',
    api: { 'GET /v1/reports/day?date=2026-03-09': () => json(dayReport([biji], { date: '2026-03-09' })), 'GET /v1/days/2026-03-09': () => json(day([], { date: '2026-03-09' })) },
  })
  await click(button('Open the day form'))
  expect(site.path()).toBe('/days/2026-03-09?from=report')
  await click(button('Back to the list'))
  expect(site.path()).toBe('/reports?date=2026-03-09')
})

it('неверная дата в адресе открывает сегодня', async () => {
  await open({ path: '/reports?date=2026-02-30' })
  expect(text()).toContain('Tuesday, March 10, 2026')
})

it('ошибка загрузки и повтор', async () => {
  const site = await open({ api: { 'GET /v1/reports/day?date=2026-03-10': () => failure('INTERNAL_ERROR', 500) } })
  expect(text()).toContain('Server error')
  site.handlers['GET /v1/reports/day?date=2026-03-10'] = () => json(report)
  await click(button('Try again'))
  expect(text()).toContain('BIJI')
})

it('новый пересчёт: расчёт, разница, сохранение', async () => {
  const site = await open({ api: { [`GET ${COUNT}`]: () => json({ expected: '1570.5', count: null }), 'POST /v1/stock-counts': () => json({ expected: '1570.5', count }, 201) } })
  await click(button('BIJI: Correct balance'))
  expect(text()).toContain('1,570.5')
  await type(field('Actual balance'), '1.500')
  expect(text()).toContain('-70.5')
  await click(button('Save'))
  expect(sent(site)).toEqual([{ method: 'POST', path: '/v1/stock-counts', body: { product_id: biji.id, date: TODAY, qty: '1500', note: null } }])
  expect(text()).toContain('Balance corrected')
  expect(site.calls.filter((call) => call.path === '/v1/reports/day?date=2026-03-10')).toHaveLength(2)
})

it('пустое и неверное число не отправляются', async () => {
  const site = await open({ api: { [`GET ${COUNT}`]: () => json({ expected: '5', count: null }) } })
  await click(button('BIJI: Correct balance'))
  await click(button('Save'))
  expect(text()).toContain('Enter a number, for example 36.3')
  expect(sent(site)).toEqual([])
})

it('существующий пересчёт меняется и отменяется', async () => {
  const site = await open({ api: { [`PATCH /v1/stock-counts/${count.id}`]: () => json({ expected: '1570.5', count: null }) } })
  await click(button('BIJI: Correct balance'))
  expect(field('Actual balance').value).toBe('1,560')
  await type(field('Actual balance'), '1561')
  await click(button('Save'))
  await click(button('BIJI: Correct balance'))
  await click(button('Cancel this correction'))
  await click([...document.querySelectorAll<HTMLElement>('.v-dialog button')].filter((element) => element.textContent?.trim() === 'Cancel this correction').at(-1)!)
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, qty: '1561', note: 'Gudang' }, { version: 3, status: 'cancelled' }])
  expect(text()).toContain('Correction cancelled')
})

it('пересчёт изменил другой: видно его число, моё не сохранено', async () => {
  const site = await open({ api: { [`PATCH /v1/stock-counts/${count.id}`]: () => failure('VERSION_CONFLICT', 409) } })
  await click(button('BIJI: Correct balance'))
  site.handlers[`GET ${COUNT}`] = () => json({ expected: '1570.5', count: { ...count, qty: '7', version: 4 } })
  await type(field('Actual balance'), '1561')
  await click(button('Save'))
  expect(field('Actual balance').value).toBe('7')
  expect(text()).toContain('Someone else has changed this record')
})

const comeBack = async () => {
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
}
it('возврат на вкладку без сети не стирает отчёт и набранное исправление', async () => {
  const site = await open({ api: { [`GET ${COUNT}`]: () => json({ expected: '5', count: null }) } })
  await click(button('BIJI: Correct balance'))
  await type(field('Actual balance'), '95')
  site.handlers['GET /v1/reports/day?date=2026-03-10'] = () => Promise.reject(new TypeError('offline'))
  await comeBack()
  expect(field('Actual balance').value).toBe('95')
  expect(document.querySelector('main')!.textContent).toContain('BIJI')
  expect(document.querySelector('main')!.textContent).toContain('Cannot reach the server')
})

it('полночь на фабрике не закрывает диалог и не меняет его дату', async () => {
  const site = await open({ api: { [`GET ${COUNT}`]: () => json({ expected: '5', count: null }), 'GET /v1/reports/day?date=2026-03-11': () => json(dayReport([], { date: '2026-03-11', today: '2026-03-11' })) } })
  await click(button('BIJI: Correct balance'))
  await type(field('Actual balance'), '95')
  site.handlers['GET /v1/days'] = () => json({ today: '2026-03-11', first_open: null, days: [] })
  await comeBack()
  expect(text()).toContain('Wednesday, March 11, 2026')
  expect([field('date').value, field('Actual balance').value]).toEqual([TODAY, '95'])
})

it('смена даты сохраняет набранное, но не чужие числа прежнего дня', async () => {
  const other = `/v1/stock-counts?product_id=${biji.id}&date=2026-03-09`
  await open({ api: { [`GET ${other}`]: () => json({ expected: '5', count: null }) } })
  await click(button('BIJI: Correct balance'))
  await type(field('date'), '2026-03-09')
  expect(field('Actual balance').value).toBe('')
  await type(field('Actual balance'), '95')
  await type(field('date'), '')
  expect(text()).toContain('Choose a date, not later than today')
  await type(field('date'), '0002-03-09')
  expect(text()).toContain('Choose a date, not later than today')
  await type(field('date'), '2026-03-09')
  expect(field('Actual balance').value).toBe('95')
})

it('закрытие диалога после ошибки обновляет отчёт', async () => {
  const site = await open({ api: { [`PATCH /v1/stock-counts/${count.id}`]: () => Promise.reject(new TypeError('offline')) } })
  await click(button('BIJI: Correct balance'))
  await type(field('Actual balance'), '7')
  await click(button('Save'))
  site.handlers['GET /v1/reports/day?date=2026-03-10'] = () => json(dayReport([{ ...biji, name: 'BIJI BARU' }]))
  await click(button('Cancel'))
  expect(text()).toContain('BIJI BARU')
})

it('в диалоге видно, в чём считается позиция', async () => {
  await open({
    api: { 'GET /v1/products': () => json({ products: [{ ...listedProduct(biji), kind: 'finished', unit: 'pack', kg_per_pack: '2.5' }] }), [`GET ${COUNT}`]: () => json({ expected: '5', count: null }) },
  })
  await click(button('BIJI: Correct balance'))
  expect(document.querySelector('.v-dialog')!.textContent).toContain('Counted in: Packs of 2.5 kg')
})

it('скрытую позицию исправить нельзя', async () => {
  await open()
  expect(() => button('OLD: Correct balance')).toThrow()
})

it('история показывает пересчёты вместе с правками дня, от новых к старым', async () => {
  const by = { name: 'Dewi Lestari', role: 'admin' }
  const zero = { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
  const common = { by, product_id: biji.id, name: 'BIJI' }
  await open({
    api: {
      [`GET /v1/days/${TODAY}/history`]: () => json({
        imported: false,
        changes: [{ at: '2026-03-10T07:00:00.000Z', by, inks: null, items: [{ product_id: roll.id, name: 'ROLL', before: zero, after: { ...zero, in: '60' }, confirmed: [] }] }],
        counts: [
          { ...common, at: '2026-03-10T09:00:00.000Z', cancelled: true, before: '24', after: '24', previous_note: null, note: null },
          { ...common, at: '2026-03-10T06:00:00.000Z', cancelled: false, before: '22.5', after: '24', previous_note: 'Gudang', note: 'Gudang' },
          { ...common, at: '2026-03-10T05:00:00.000Z', cancelled: false, before: '22.5', after: '22.5', previous_note: 'Rak 2', note: null },
        ],
      }),
    },
  })
  await click(button('History'))
  const cards = [...document.querySelectorAll('.v-dialog .v-card .v-card')].map((card) => card.textContent!.replace(/\s+/g, ' '))
  expect(cards).toHaveLength(4)
  expect(cards[0]).toContain('Correction cancelled: 24')
  expect(cards[1]).toContain('In: 0 → 60')
  expect(cards[2]).toMatch(/Counted balance: 22.5 → 24.*Note: Gudang/)
  expect(cards[3]).toContain('Note: Rak 2 → —')
})

it('меню администратора ведёт с отчёта на дни', async () => {
  const site = await open({ api: { 'GET /v1/me': () => json(dewi) } })
  await click(button('Daily data'))
  expect(site.path()).toBe('/days')
})
