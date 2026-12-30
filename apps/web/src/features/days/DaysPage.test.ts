import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { day, listed, stages, TODAY } from '../../../test/days.ts'
import { budi, button, click, dewi, failure, json, openSite, text } from '../../../test/site.ts'

const LIST = 'GET /v1/days'
type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const days = [listed('2026-03-09', 'partial'), listed('2026-03-07', 'full', null)]
const open = (options: { me?: object; width?: number; list?: object; api?: Api } = {}) =>
  openSite({
    path: '/days', width: options.width ?? 1280,
    api: {
      'GET /v1/me': () => json(options.me ?? budi),
      [LIST]: () => json({ today: TODAY, first_open: '2026-03-04', days, ...options.list }),
      ...options.api,
    },
  })
const rows = () => [...document.querySelectorAll<HTMLElement>('main .v-list-item')].map((row) => row.textContent!.replace(/\s+/g, ' ').trim())
/** У закрытого дня этого атрибута нет. */
const calendarDay = (date: string) => document.querySelector<HTMLElement>(`[data-v-date="${date}"]`)

const card = () => document.querySelector<HTMLElement>('main .v-card')!.textContent!
const cells = () => [...document.querySelectorAll<HTMLElement>('main tbody tr')].map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent!.trim()))

it('на компьютере таблица: дни от старых к новым, статус каждого этапа, этап открывается сразу', async () => {
  const site = await open({
    list: { days: [{ ...listed('2026-03-09', 'partial'), stages: stages({ roll: 'done', sablon: 'none', lem: 'started' }) }, listed('2026-03-07', 'full', null)] },
    api: { 'GET /v1/days/2026-03-09': () => json(day([], { date: '2026-03-09' })) },
  })
  expect(cells().map(([date]) => date)).toEqual(['Wed, Mar 4', 'Thu, Mar 5', 'Fri, Mar 6', 'Sat, Mar 7', 'Sun, Mar 8', 'Mon, Mar 9', 'Tue, Mar 10'])
  expect(cells()[5]!.slice(1)).toEqual(['Done', 'No work', 'Has data', 'Not filled', 'Not filled', 'Partly filled'])
  expect(cells()[3]!.at(-1)).toBe('FilledData from Excel')
  await click(document.querySelector<HTMLElement>('a[aria-label="Mon, Mar 9, Mesin Lem: Has data"]')!)
  expect(site.path()).toBe('/days/2026-03-09/lem')
})

it('на телефоне список: пропущенные дни видны, у начатых — сколько этапов закончено', async () => {
  await open({ width: 390, list: { days: [{ ...listed('2026-03-09', 'partial'), stages: stages({ roll: 'done' }) }, listed('2026-03-07', 'full', null)] } })
  expect(rows()).toHaveLength(7)
  expect(rows()[3]).toMatch(/Sat, Mar 7.*Mesin Lem: 3 · Jenis Barang: 2.*Filled/)
  expect(rows()[4]).toMatch(/Sun, Mar 8.*Empty/)
  expect(rows()[5]).toMatch(/Mon, Mar 9.*1 of 5 stages done.*Budi Santoso.*Partly filled/)
})

it('сверху самый ранний незаконченный день, сегодняшний открывается отдельной кнопкой', async () => {
  const full = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07'].map((date) => listed(date, 'full'))
  const one = (date: string) => ({ [`GET /v1/days?from=${date}&to=${date}`]: () => json({ today: TODAY, first_open: '2026-03-04', days: [] }) })
  const site = await open({ list: { days: [...full, listed('2026-03-08', 'partial')] }, api: { ...one('2026-03-08'), ...one(TODAY) } })
  expect(card()).toMatch(/Day to finish.*Partly filled.*Sunday, March 8, 2026.*0 of 5 stages done.*Stages not finished.*Roll PP.*Sablon.*Last changed by Budi Santoso/)
  await click(button('Open today'))
  expect(site.path()).toBe(`/days/${TODAY}`)
  await site.router.push('/days')
  await flushPromises()
  await click(button('Continue'))
  expect(site.path()).toBe('/days/2026-03-08')
})

it('прошлые дни закончены: сверху сегодняшний', async () => {
  await open({ list: { days: ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09'].map((date) => listed(date, 'full')) } })
  expect(card()).toMatch(/Today.*Empty.*Tuesday, March 10, 2026/)
  expect(card()).not.toContain('Last changed')
  expect(button('Fill in')).toBeTruthy()
  expect(text()).not.toContain('Open today')
})

it('на индонезийском', async () => {
  await open({ me: { ...budi, locale: 'id' } })
  expect(text()).toContain('Rabu, 04 Maret 2026')
  expect(text()).toContain('Hari yang belum selesai')
  expect(button('Isi')).toBeTruthy()
})

it('календарь работника: открыты семь дней, дни с записями отмечены', async () => {
  const site = await open({
    api: {
      'GET /v1/days?from=2026-03-04&to=2026-03-10': () => json({ today: TODAY, first_open: '2026-03-04', days }),
      'GET /v1/days?from=2026-03-05&to=2026-03-05': () => json({ today: TODAY, first_open: '2026-03-04', days: [] }),
    },
  })
  await click(button('Another day'))
  const enabled = (date: string) => calendarDay(date) !== null
  expect(enabled('2026-03-04')).toBe(true)
  expect(enabled('2026-03-03')).toBe(false)
  expect(enabled('2026-03-11')).toBe(false)
  expect(calendarDay('2026-03-09')!.querySelector('.v-badge')).not.toBeNull()
  expect(calendarDay('2026-03-08')!.querySelector('.v-badge')).toBeNull()
  expect(text()).toContain('For an older day, ask an administrator.')
  await click(calendarDay('2026-03-05')!)
  expect(site.path()).toBe('/days/2026-03-05')
})

it('календарь администратора: открыт любой прошедший день, отметки подгружаются по месяцам', async () => {
  const site = await open({
    me: dewi, list: { first_open: null },
    api: {
      'GET /v1/days?from=2026-03-01&to=2026-03-10': () => json({ today: TODAY, first_open: null, days }),
      'GET /v1/days?from=2026-02-01&to=2026-02-28': () => json({ today: TODAY, first_open: null, days: [listed('2026-02-11', 'full')] }),
    },
  })
  await click(button('Another day'))
  expect(calendarDay('2026-03-01')).not.toBeNull()
  expect(text()).not.toContain('ask an administrator')
  await click(document.querySelector<HTMLElement>('[data-testid="prev-month"]')!)
  await flushPromises()
  expect(site.calls.at(-1)!.path).toBe('/v1/days?from=2026-02-01&to=2026-02-28')
  expect(calendarDay('2026-02-11')!.querySelector('.v-badge')).not.toBeNull()
})

it('не загрузилось: причина и повтор', async () => {
  const site = await open({ api: { [LIST]: () => failure('INTERNAL_ERROR', 500) } })
  expect(text()).toContain('Server error. Try again.')
  site.handlers[LIST] = () => json({ today: TODAY, first_open: null, days })
  await click(button('Try again'))
  expect(cells()).toHaveLength(7)
})

it('обновление не удалось: причина видна, прежний список остаётся', async () => {
  const site = await open()
  site.handlers[LIST] = () => failure('INTERNAL_ERROR', 500)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(text()).toContain('Server error. Try again.')
  expect(cells()).toHaveLength(7)
  expect(button('Fill in')).toBeTruthy()
  site.handlers[LIST] = () => json({ today: TODAY, first_open: null, days })
  await click(button('Try again'))
  expect(text()).not.toContain('Server error. Try again.')
})

it('вернулись к открытой вкладке на следующий день: «Сегодня» обновляется', async () => {
  const site = await open()
  site.handlers[LIST] = () => json({ today: '2026-03-11', first_open: '2026-03-05', days })
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(cells().at(-1)![0]).toBe('Wed, Mar 11')
})

it('«Данные из Excel» пишем только у дня, который не вносили на сайте', async () => {
  await open({ list: { days: [listed('2026-03-07', 'full', null), listed('2026-03-09', 'full')] } })
  expect(cells()[3]!.at(-1)).toBe('FilledData from Excel')
  expect(cells()[5]!.at(-1)).toBe('Filled')
})
