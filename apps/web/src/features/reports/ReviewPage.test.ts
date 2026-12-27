import type { Changes, Review } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { TODAY } from '../../../test/days.ts'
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
  days: [{ date: '2026-03-08', status: 'empty' }, { date: '2026-03-07', status: 'jenis_only' }, { date: '2026-03-04', status: 'lem_only' }], ...change,
})
const zero = { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
const item = (id: string, change: Partial<Changes['items'][number]> = {}): Changes['items'][number] => ({
  id, date: '2026-03-05', at: '2026-03-06T08:20:00.000Z', by: { name: 'Budi Santoso', role: 'worker' }, product: biji,
  reasons: [{ code: 'NOT_ENOUGH_STOCK', column: null }, { code: 'UNUSUALLY_LARGE', column: 'out' }], before: { ...zero, out: '8' }, after: { ...zero, out: '80' }, ...change,
})
const changes = (change: Partial<Changes> = {}): Changes => ({ items: [item('5-1')], total: 1, products: [{ id: biji.id, name: 'BIJI' }, { id: pack.id, name: 'PP PACK' }], next_cursor: null, ...change })
const open = (path: string, api: Api = {}, width = 1280) => openSite({ path, width, api: { [REVIEW]: () => json(review()), [CHANGES]: () => json(changes()), ...api } })
const main = () => document.querySelector('main')!.textContent!.replace(/\s+/g, ' ')
const link = (text: string) => [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find((element) => element.textContent!.includes(text))

it.each([1280, 390])('блок на обзоре: материалы, дни и изменения считаются отдельно (ширина %i)', async (width) => {
  const site = await open('/reports?period=month', {}, width)
  for (const part of ['Needs review', '2 raw materials: less than 7 days of stock or below zeroAs of Mar 10, 2026', '2 days with only one part recorded', '1 day without records', '3 data changes to look at']) expect(main()).toContain(part)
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
  for (const part of ['Mar 8No records', 'Mar 7Only Jenis Barang', 'Mar 4Only Mesin Lem', 'Data changes (2)', 'Saved with a balance below zero', 'Large number confirmed (Out)', 'Out: 8 → 80 kg', 'Budi Santoso', 'Income entered by hand', 'In: 50 → 55 kg', 'They may have been corrected since']) expect(main()).toContain(part)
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
