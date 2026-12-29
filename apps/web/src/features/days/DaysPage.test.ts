import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { day, listed, TODAY } from '../../../test/days.ts'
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
/** Подписи и числа стоят в разных элементах, поэтому между ними пробел. */
const today = () => {
  const texts = document.createTreeWalker(document.querySelector('main .v-card')!, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  while (texts.nextNode()) parts.push(texts.currentNode.textContent!.trim())
  return parts.filter(Boolean).join(' ')
}
/** У закрытого дня этого атрибута нет. */
const calendarDay = (date: string) => document.querySelector<HTMLElement>(`[data-v-date="${date}"]`)

it.each([1280, 390])('сегодня отдельно, ниже шесть прошлых дней, пропущенные видны (ширина %i)', async (width) => {
  await open({ width })
  expect(text()).toContain('Tuesday, March 10, 2026')
  expect(button('Fill in')).toBeTruthy()
  expect(rows()).toHaveLength(6)
  // На телефоне дата короче: рядом стоит статус.
  const dates = width === 390 ? ['Mon, Mar 9', 'Sun, Mar 8', 'Sat, Mar 7', 'Wed, Mar 4'] : ['Monday, March 9, 2026', 'Sunday, March 8, 2026', 'Saturday, March 7, 2026', 'Wednesday, March 4, 2026']
  expect(rows()[0]).toMatch(new RegExp(`${dates[0]}.*Mesin Lem: 3 · Jenis Barang: 0.*Budi Santoso.*Partly filled`))
  expect(rows()[1]).toMatch(new RegExp(`${dates[1]}.*Empty`))
  expect(rows()[2]).toMatch(new RegExp(`${dates[2]}.*Filled`))
  expect(rows()[5]).toContain(dates[3])
})

it.each([
  ['full', 'Filled', '3 items', '2 items', 'Continue'],
  ['partial', 'Partly filled', '3 items', '0 items', 'Continue'],
  ['empty', 'Empty', '0 items', '0 items', 'Fill in'],
] as const)('блок «Сегодня»: статус %s, число позиций отдельно по частям, день можно открыть', async (status, title, lem, jenis, action) => {
  const site = await open({ list: { days: [listed(TODAY, status)] }, api: { [`GET /v1/days/${TODAY}`]: () => json(day([])) } })
  expect(today()).toMatch(new RegExp(`Today.*${title}.*Tuesday, March 10, 2026.*Mesin Lem ${lem}.*Jenis Barang ${jenis}.*Roll PP ${status === 'full' ? 1 : 0}`))
  await click(button(action))
  expect(site.path()).toBe(`/days/${TODAY}`)
})

it('за сегодня записей нет: в обеих частях ноль, об изменении ничего', async () => {
  await open()
  expect(today()).toMatch(/Empty.*Mesin Lem 0 items.*Jenis Barang 0 items/)
  expect(today()).not.toContain('Last changed')
})

it.each([['Budi Santoso', true], [null, false]] as const)('кто менял сегодняшний день: %s', async (name, shown) => {
  await open({ list: { days: [listed(TODAY, 'partial', name)] } })
  expect(today()!.includes('Last changed by Budi Santoso, Mar 10')).toBe(shown)
  expect(today()!.includes('Last changed')).toBe(shown)
})

it('за сегодня уже есть записи: кнопка «Продолжить»', async () => {
  await open({ list: { days: [listed(TODAY, 'partial')] } })
  expect(button('Continue')).toBeTruthy()
})

it('на индонезийском', async () => {
  await open({ me: { ...budi, locale: 'id' } })
  expect(text()).toContain('Selasa, 10 Maret 2026')
  expect(button('Isi')).toBeTruthy()
})

it('день открывается по нажатию', async () => {
  const site = await open({ api: { 'GET /v1/days/2026-03-09': () => json(day([], { date: '2026-03-09' })) } })
  await click(document.querySelector<HTMLElement>('main .v-list-item')!)
  expect(site.path()).toBe('/days/2026-03-09')
})

it('календарь работника: открыты семь дней, дни с записями отмечены', async () => {
  const site = await open({
    api: {
      'GET /v1/days?from=2026-03-04&to=2026-03-10': () => json({ today: TODAY, first_open: '2026-03-04', days }),
      'GET /v1/days/2026-03-05': () => json(day([], { date: '2026-03-05' })),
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
  expect(rows()).toHaveLength(6)
})

it('обновление не удалось: причина видна, прежний список остаётся', async () => {
  const site = await open()
  site.handlers[LIST] = () => failure('INTERNAL_ERROR', 500)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(text()).toContain('Server error. Try again.')
  expect(rows()).toHaveLength(6)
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
  expect(text()).toContain('Wednesday, March 11, 2026')
  expect(rows()[0]).toContain('Tuesday, March 10, 2026')
})
