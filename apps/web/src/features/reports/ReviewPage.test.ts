import type { Changes, Review } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { TODAY } from '../../../test/days.ts'
import { dayReport } from '../../../test/reports.ts'
import { button, click, failure, json, openSite } from '../../../test/site.ts'

type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const MARCH = `from=2026-03-01&to=${TODAY}`
const REVIEW = `GET /v1/reports/review?${MARCH}`
const CHANGES = `GET /v1/reports/changes?${MARCH}`
const LIST = '/reports?period=month&view=review'
const biji = { id: '00000000-0000-4000-8000-00000000b111', name: 'BIJI', unit: 'kg' as const, kind: 'raw' as const }
const pack = { id: '00000000-0000-4000-8000-00000000bac0', name: 'PP PACK', unit: 'kg' as const, kind: 'raw' as const }
const review = (change: Partial<Review> = {}): Review => ({
  from: '2026-03-01', to: TODAY, low: 2, changes: 3,
  days: [{ date: '2026-03-08', status: 'empty', missing: ['lem', 'jenis'], stages: [] }, { date: '2026-03-07', status: 'partial', missing: ['lem', 'roll'], stages: [] }, { date: '2026-03-04', status: 'partial', missing: ['jenis'], stages: [] }], ...change,
})
const zero = { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
const item = (id: string, change: Partial<Changes['items'][number]> = {}): Changes['items'][number] => ({
  id, date: '2026-03-05', at: '2026-03-06T08:20:00.000Z', by: { name: 'Budi Santoso', role: 'worker' }, product: biji,
  reasons: [{ code: 'NOT_ENOUGH_STOCK', column: null }, { code: 'UNUSUALLY_LARGE', column: 'out' }], before: { ...zero, out: '8' }, after: { ...zero, out: '80' }, ...change,
})
const changes = (change: Partial<Changes> = {}): Changes => ({ items: [item('5-1')], total: 1, products: [{ id: biji.id, name: 'BIJI' }, { id: pack.id, name: 'PP PACK' }], next_cursor: null, ...change })
const open = (path: string, api: Api = {}, width = 1280) => openSite({ path, width, api: { [REVIEW]: () => json(review()), [CHANGES]: () => json(changes()), ...api } })
const main = () => document.querySelector('main')!.textContent!.replace(/\s+/g, ' ')
const tab = (text: string) => [...document.querySelectorAll<HTMLElement>('[role=tab]')].find((element) => element.textContent!.includes(text))!
const link = (text: string) => [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find((element) => element.textContent!.includes(text))

it.each([1280, 390])('блок на обзоре: материалы, дни и изменения считаются отдельно (ширина %i)', async (width) => {
  const site = await open('/reports?period=month', {}, width)
  for (const part of ['Needs review', '2 raw materials: less than 7 days of stock or below zeroAs of Mar 10, 2026', '2 days not fully recorded', '1 day without records', '3 data changes to look at']) expect(main()).toContain(part)
  expect(link('2 raw materials')!.getAttribute('href')).toBe('/reports?period=month&view=stock&show=low')
  await click(link('1 day without')!)
  expect(site.path()).toBe(LIST)
  await click(link('Overview')!)
  expect(site.path()).toBe('/reports?period=month')
})

it('нулевых строк нет, а если всё по нулям — нет и блока; ошибка за «всё хорошо» не выдаётся', async () => {
  await open('/reports?period=month', { [REVIEW]: () => json(review({ low: 0, days: [] })) })
  expect(main()).toContain('3 data changes')
  expect(main()).not.toContain('raw materials:')
  await openSite({ path: '/reports?period=month', api: { [REVIEW]: () => json(review({ low: 0, days: [], changes: 0 })) } })
  expect([...document.querySelectorAll('main')].at(-1)!.textContent).not.toContain('Needs review')
  const site = await openSite({ path: '/reports?period=month', api: { [REVIEW]: () => failure('INTERNAL_ERROR', 500) } })
  const root = site.page.element as HTMLElement
  expect(root.textContent).toContain('Needs review')
  expect(root.textContent).toContain('Produced')
  site.handlers[REVIEW] = () => json(review())
  await click(button('Try again', root))
  expect(root.textContent).toContain('1 day without records')
})

it('список: дни ведут в отчёт за день, операция показывает причины, «было — стало», автора и историю', async () => {
  const site = await open(LIST, {
    [`GET /v1/days/2026-03-05/history?product_id=${biji.id}`]: () => json({ changes: [], counts: [], imported: true }),
    [CHANGES]: () => json(changes({ total: 2, items: [item('5-1'), item('4-1', { product: pack, by: null, reasons: [{ code: 'PP_PACK_EDITED', column: null }], before: { ...zero, in: '50', in_is_auto: true }, after: { ...zero, in: '55' } })] })),
  })
  expect(main()).toContain('Days without full records (3)')
  for (const part of ['Mar 8No records', 'Mar 7Not filled in: Mesin Lem, Roll PP', 'Mar 4Not filled in: Jenis Barang', 'Data changes (2)', 'Saved with a balance below zero', 'Large number confirmed (Out)', 'Out: 8 → 80 kg', 'Budi Santoso', '"In" set by hand', 'In: 50 → 55 kg', 'They may have been corrected since']) expect(main()).toContain(part)
  expect(link('Mar 7')!.getAttribute('href')).toBe('/reports?date=2026-03-07&view=review')
  await click(document.querySelector<HTMLElement>('main [aria-label^="History: BIJI"]')!)
  expect(site.calls.at(-1)!.path).toBe(`/v1/days/2026-03-05/history?product_id=${biji.id}`)
  expect(document.querySelector('.v-dialog')!.textContent).toContain('From Excel')
})

it('фильтры записаны в адресе; ничего не нашлось — их можно сбросить', async () => {
  const site = await open(`${LIST}&reason=UNUSUAL_COLUMN&product=${biji.id}`, { [`${CHANGES}&reason=UNUSUAL_COLUMN&product_id=${biji.id}`]: () => json(changes({ items: [], total: 0 })) })
  expect(main()).toContain('Nothing matches')
  await click(button('Reset'))
  expect(site.path()).toBe(LIST)
  expect(main()).toContain('Data changes (1)')
})

it('следующая страница дописывается, при ошибке первая остаётся; смена фильтра начинает сначала', async () => {
  const next = `${CHANGES}&cursor=5-1`
  const site = await open(LIST, {
    [CHANGES]: () => json(changes({ total: 2, next_cursor: '5-1' })), [next]: () => failure('INTERNAL_ERROR', 500),
    [`${CHANGES}&reason=PP_PACK_EDITED`]: () => json(changes({ items: [item('4-1', { product: pack })] })),
  })
  await click(button('Show more (1 of 2)'))
  expect(main()).toContain('BIJI')
  site.handlers[next] = () => json(changes({ total: 2, items: [item('4-1', { product: pack })] }))
  await click(button('Try again'))
  expect(document.querySelectorAll('#changes .v-card')).toHaveLength(2)
  expect(main()).not.toContain('Show more')
  await site.router.replace(`${LIST}&reason=PP_PACK_EDITED`)
  await flushPromises()
  expect(document.querySelectorAll('#changes .v-card')).toHaveLength(1)
})

it('поздний ответ на следующую страницу не попадает в другой фильтр', async () => {
  let late!: (response: Response) => void
  const site = await open(LIST, {
    [CHANGES]: () => json(changes({ total: 2, next_cursor: '5-1' })), [`${CHANGES}&cursor=5-1`]: () => new Promise<Response>((resolve) => { late = resolve }),
    [`${CHANGES}&reason=UNUSUALLY_LARGE`]: () => json(changes()),
  })
  await click(button('Show more (1 of 2)'))
  await site.router.replace(`${LIST}&reason=UNUSUALLY_LARGE`)
  await flushPromises()
  late(json(changes({ items: [item('4-1', { product: pack })] })))
  await flushPromises()
  expect(document.querySelectorAll('#changes .v-card')).toHaveLength(1)
})

it('фильтр по позиции и сброс не прокручивают страницу, другой экран — наверх', async () => {
  const site = await open(LIST, { [`${CHANGES}&product_id=${pack.id}`]: () => json(changes()) })
  const scroll = site.router.options.scrollBehavior!
  const at = (path: string) => site.router.resolve(path) as Parameters<typeof scroll>[0]
  const move = (to: string, from: string) => scroll(at(to), at(from) as Parameters<typeof scroll>[1], null)
  expect(await move(`${LIST}&product=${pack.id}`, LIST)).toBe(false)
  expect(await move(LIST, `${LIST}&product=${pack.id}`)).toBe(false)
  expect(await move(LIST, '/reports?period=month')).toEqual({ top: 0 })
  expect(await move(`/reports?date=2026-03-05&product=${pack.id}`, LIST)).toEqual({ top: 0 })
})

it('ссылка к изменениям ждёт список дней: иначе он сдвинул бы их вниз', async () => {
  let answer!: (response: Response) => void
  await open(LIST, { [REVIEW]: () => new Promise<Response>((resolve) => { answer = resolve }) })
  expect(document.querySelector('#changes')).toBeNull()
  expect(main()).toContain('Data changes (1)')
  answer(json(review()))
  await flushPromises()
  expect(document.querySelector('#changes')).toBeTruthy()
})

it('раскрытый список дней остаётся раскрытым после «Назад»', async () => {
  const days = Array.from({ length: 12 }, (_, index) => ({ date: `2026-02-${String(28 - index).padStart(2, '0')}`, status: 'empty' as const, missing: ['lem' as const], stages: [] }))
  const site = await open(LIST, { [REVIEW]: () => json(review({ days })), 'GET /v1/reports/day?date=2026-02-17': () => json(dayReport([])) })
  await click(button('View all'))
  await click(link('Feb 17')!)
  expect(site.path()).toContain('date=2026-02-17')
  site.router.back()
  await vi.waitFor(() => expect(main()).toContain('Feb 17'))
})

it('обновление при возвращении не трогает список, пока грузится следующая страница', async () => {
  let late!: (response: Response) => void
  const site = await open(LIST, { [CHANGES]: () => json(changes({ total: 2, next_cursor: '5-1' })), [`${CHANGES}&cursor=5-1`]: () => new Promise<Response>((resolve) => { late = resolve }) })
  await click(button('Show more (1 of 2)'))
  const before = site.calls.filter(({ path }) => path.includes('/changes')).length
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(site.calls.filter(({ path }) => path.includes('/changes')).length).toBe(before)
  late(json(changes({ total: 2, items: [item('4-1', { product: pack })] })))
  await flushPromises()
  expect(document.querySelectorAll('#changes .v-card')).toHaveLength(2)
})

it('сохранено в другом году — год виден', async () => {
  await open(LIST, { [CHANGES]: () => json(changes({ items: [item('5-1', { at: '2027-01-06T08:20:00.000Z' })] })) })
  expect(main()).toContain('Jan 6, 2027')
})

it('возврат на обзор не запрашивает прежние сравнение и сводку заново', async () => {
  const site = await open('/reports?period=month&compare=previous', {
    [`GET /v1/reports/comparison?${MARCH}&compare=previous&period=month`]: () => json({ from: '2026-03-01', to: TODAY, compare: 'previous', base: null, reason: 'overlap', changes: null }),
  })
  const count = (name: string) => site.calls.filter(({ path }) => path.includes(`/reports/${name}`)).length
  for (let i = 0; i < 2; i++) {
    await click(tab('Tables'))
    await click(tab('Overview'))
  }
  await click(link('1 day without')!)
  expect([count('totals'), count('comparison'), count('review?')]).toEqual([1, 1, 1])
})
