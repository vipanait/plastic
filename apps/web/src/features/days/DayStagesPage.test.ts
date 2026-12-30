import type { Day, DayProduct } from '@plastic/contracts'
import { expect, it, vi } from 'vitest'
import { day, entry, item, listed, size, stages, TODAY, type } from '../../../test/days.ts'
import { budi, button, click, dewi, failure, json, openSite, text } from '../../../test/site.ts'

const ONE = `GET /v1/days?from=${TODAY}&to=${TODAY}`
const GET = `GET /v1/days/${TODAY}`
const PATCH = `PATCH /v1/days/${TODAY}`
const put = (stage: string) => `PUT /v1/days/${TODAY}/stages/${stage}`
type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const one = (change: Parameters<typeof stages>[0] | null) => () =>
  json({ today: TODAY, first_open: '2026-03-04', days: change ? [{ ...listed(TODAY, 'partial'), stages: stages(change) }] : [] })
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const focused = () => document.activeElement as HTMLElement
const until = (check: () => void) => vi.waitFor(check, { timeout: 2000 })
const footer = () => [...document.querySelectorAll<HTMLElement>('.v-footer button')].map((found) => found.textContent!.trim())
const openStage = (stage: string, products: DayProduct[], options: { api?: Api; change?: Partial<Day>; width?: number } = {}) =>
  openSite({
    path: `/days/${TODAY}/${stage}`, width: options.width ?? 1280,
    api: { 'GET /v1/me': () => json(budi), [GET]: () => json(day(products, options.change)), [ONE]: one({}), ...options.api },
  })
const marks = (site: Awaited<ReturnType<typeof openStage>>) => site.calls.filter((call) => call.method === 'PUT').map((call) => [call.path.split('/').at(-1), (call.body as any).mark])

it.each([1280, 390])('день: этапы по порядку производства, статус и автор отметки, переход в этап (ширина %i)', async (width) => {
  const site = await openSite({
    path: `/days/${TODAY}`, width,
    api: { 'GET /v1/me': () => json(budi), [ONE]: one({ roll: 'done', sablon: 'none', lem: 'started' }), [GET]: () => json(day([])) },
  })
  const rows = [...document.querySelectorAll<HTMLElement>('main .v-list-item')]
  expect(rows.map((row) => row.querySelector('.v-list-item-title')!.textContent)).toEqual(['Roll PP', 'Sablon (printing)', 'Mesin Lem', 'Pipet Setengah Jadi (semi-finished)', 'PIPET (finished)'])
  expect(rows[0]!.textContent).toMatch(/Budi Santoso.*Done/)
  expect(rows[1]!.textContent).toContain('No work')
  expect(rows[2]!.textContent).toMatch(/Filled: 1.*Has data/)
  expect(text()).toContain('2 of 5 stages done')
  expect(text()).not.toContain('Day off')
  await click(rows[2]!)
  expect(site.path()).toBe(`/days/${TODAY}/lem`)
})

it('пустой день можно отметить выходным: после подтверждения отмечены все этапы', async () => {
  const api: Api = Object.fromEntries(['roll', 'sablon', 'lem', 'raw', 'goods'].map((stage) => [put(stage), () => json(day([]))]))
  const site = await openSite({ path: `/days/${TODAY}`, api: { 'GET /v1/me': () => json(budi), [ONE]: one(null), ...api } })
  await click(button('Day off: no work'))
  expect(marks(site)).toEqual([])
  site.handlers[ONE] = one({ roll: 'none', sablon: 'none', lem: 'none', raw: 'none', goods: 'none' })
  await click(button('No work'))
  expect(marks(site)).toEqual(['roll', 'sablon', 'lem', 'raw', 'goods'].map((stage) => [stage, 'none']))
  expect(text()).toContain('5 of 5 stages done')
})

it('выходной оборвался посередине: кнопка осталась и отмечает только остальные этапы', async () => {
  const site = await openSite({
    path: `/days/${TODAY}`, api: { 'GET /v1/me': () => json(budi), [ONE]: one(null), [put('roll')]: () => json(day([])), [put('sablon')]: () => failure('INTERNAL_ERROR', 500) },
  })
  await click(button('Day off: no work'))
  site.handlers[ONE] = one({ roll: 'none' })
  await click(button('No work'))
  for (const stage of ['sablon', 'lem', 'raw', 'goods']) site.handlers[put(stage)] = () => json(day([]))
  await click(button('Day off: no work'))
  await click(button('No work'))
  expect(marks(site).map(([stage]) => stage)).toEqual(['roll', 'sablon', 'sablon', 'lem', 'raw', 'goods'])
})

it('нехватка PP PACK из этапа Mesin Lem: «Исправить» ведёт к изменённому размеру L', async () => {
  const [sizeL, pack] = [size('10X20 L', { opening: '50' }), item('PP PACK', { is_pp_pack: true })]
  await openStage('lem', [size('8X15'), sizeL, pack], {
    api: { [PATCH]: () => json({ error: { code: 'NOT_ENOUGH_STOCK', items: [{ product_id: pack.id, code: 'NOT_ENOUGH_STOCK', date: TODAY }] } }, 409) },
  })
  await type(field('Search'), '10X20')
  await type(field('10X20 L: In'), '5')
  await click(button('Save for now'))
  await click(button('Fix'))
  await until(() => expect(focused()).toBe(button('10X20 L: Details')))
})

it('из отчёта: назад возвращает в отчёт и со страницы дня, и через этап', async () => {
  const site = await openSite({ path: `/days/${TODAY}?from=report`, api: { 'GET /v1/me': () => json(dewi), [ONE]: one({}), [GET]: () => json(day([])) } })
  await click(document.querySelector<HTMLElement>('main .v-list-item')!)
  expect(site.path()).toBe(`/days/${TODAY}/roll?from=report`)
  await click(button('Back to the list'))
  expect(site.path()).toBe(`/days/${TODAY}?from=report`)
  await click(button('Back to the list'))
  expect(site.path()).toMatch(/^\/reports\?/)
})

it('день закрыт работнику: причина вместо этапов', async () => {
  await openSite({ path: `/days/${TODAY}`, api: { 'GET /v1/me': () => json(budi), [ONE]: () => failure('DAY_CLOSED', 403) } })
  expect(document.querySelector('main .v-list-item')).toBeNull()
  expect(button('Try again')).toBeTruthy()
})

it('этап: только свои позиции; «Сохранить, готово» сохраняет, отмечает и предлагает следующий', async () => {
  const sized = size('10X20')
  const saved = () => day([{ ...sized, entry: entry({ in: '5' }) }], { stages: stages({ lem: 'started' }) })
  const site = await openStage('lem', [sized, item('BIJI')], {
    api: { [PATCH]: () => json(saved()), [put('lem')]: () => json({ ...saved(), stages: stages({ lem: 'done' }) }) },
  })
  expect(footer()).toEqual(['Save for now', 'No work'])
  expect(field('BIJI: In')).toBeNull()
  await type(field('Search'), '10X20')
  await type(field('10X20: In'), '5')
  expect(footer()).toEqual(['Save for now', 'Save and finish'])
  await click(button('Save and finish'))
  expect(site.calls.filter((call) => call.method !== 'GET').map((call) => call.method)).toEqual(['PATCH', 'PUT'])
  expect(marks(site)).toEqual([['lem', 'done']])
  expect(text()).toContain('Stage marked as done')
  expect(footer()).toEqual(['Mark as not done', 'Next: Pipet Setengah Jadi'])
  await click(button('Next: Pipet Setengah Jadi'))
  expect(site.path()).toBe(`/days/${TODAY}/raw`)
})

it('«Сохранить пока» не отмечает этап', async () => {
  const raw = item('BIJI')
  const site = await openStage('raw', [raw], { api: { [PATCH]: () => json(day([{ ...raw, entry: entry({ in: '5' }) }], { stages: stages({ raw: 'started' }) })) } })
  await type(field('BIJI: In'), '5')
  await click(button('Save for now'))
  expect(marks(site)).toEqual([])
  expect(footer()).toEqual(['Save for now', 'Done'])
})

it('сервер спросил подтверждение: отметка ставится после «Всё верно», а после отказа — нет', async () => {
  const raw = item('BIJI')
  const ask = () => json({ error: { code: 'CONFIRMATION_REQUIRED', items: [{ product_id: raw.id, code: 'UNUSUALLY_LARGE', column: 'in' }] } }, 409)
  const site = await openStage('raw', [raw], { api: { [PATCH]: ask, [put('raw')]: () => json(day([raw], { stages: stages({ raw: 'done' }) })) } })
  await type(field('BIJI: In'), '9000')
  await click(button('Save and finish'))
  expect(marks(site)).toEqual([])
  await click(button('Fix'))
  site.handlers[PATCH] = () => json(day([{ ...raw, entry: entry({ in: '9000' }) }], { stages: stages({ raw: 'started' }) }))
  await click(button('Save for now'))
  expect(marks(site)).toEqual([])

  site.handlers[PATCH] = ask
  await type(field('BIJI: In'), '9500')
  await click(button('Save and finish'))
  site.handlers[PATCH] = () => json(day([{ ...raw, entry: entry({ in: '9500' }) }], { stages: stages({ raw: 'started' }) }))
  await click(button('All correct'))
  expect(marks(site)).toEqual([['raw', 'done']])
})

it('отметка не сохранилась: числа уже сохранены, можно повторить', async () => {
  const raw = item('BIJI')
  const site = await openStage('raw', [raw], {
    api: { [PATCH]: () => json(day([{ ...raw, entry: entry({ in: '5' }) }], { stages: stages({ raw: 'started' }) })), [put('raw')]: () => failure('INTERNAL_ERROR', 500) },
  })
  await type(field('BIJI: In'), '5')
  await click(button('Save and finish'))
  expect(text()).toContain('Server error. Try again.')
  site.handlers[put('raw')] = () => json(day([raw], { stages: stages({ raw: 'done' }) }))
  await click(button('Done'))
  expect(site.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1)
  expect(footer()[0]).toBe('Mark as not done')
})

it('законченный этап можно дополнить и вернуть; когда готовы все — назад к дням', async () => {
  const raw = item('BIJI', { entry: entry({ in: '5' }) })
  const ready = { roll: 'done', sablon: 'none', lem: 'done', raw: 'done', goods: 'done' } as const
  const site = await openStage('raw', [raw], { change: { stages: stages(ready) }, api: { [put('raw')]: () => json(day([raw], { stages: stages({ ...ready, raw: 'started' }) })) } })
  expect(footer()).toEqual(['Mark as not done', 'Back to days'])
  await type(field('BIJI: In'), '6')
  expect(footer()).toEqual(['Save'])
  await type(field('BIJI: In'), '5')
  await click(button('Mark as not done'))
  expect(marks(site)).toEqual([['raw', null]])
  expect(footer()).toEqual(['Save for now', 'Done'])
})

it('пока Mesin Lem не начат, в сырье сказано, почему приход PP PACK нулевой', async () => {
  const products = [size('10X20 L'), item('PP PACK', { is_pp_pack: true })]
  await openStage('raw', products)
  expect(text()).toContain('Mesin Lem is not filled in yet')
  document.body.innerHTML = ''
  await openStage('raw', products, { change: { stages: stages({ lem: 'none' }) } })
  expect(text()).not.toContain('Mesin Lem is not filled in yet')
})

it.each([1280, 390])('Sablon: рулоны на печать одним полем, краска и растворитель отдельно (ширина %i)', async (width) => {
  const roll = item('10X0.3', { kind: 'roll', entry: entry({ out: '10' }) })
  const site = await openStage('sablon', [roll, item('LAIN', { kind: 'roll', entry: entry({ out: '5', out_other: '5', out_reason: 'longsong' }) })], {
    width, api: { [PATCH]: () => json(day([roll], { stages: stages({ sablon: 'started' }) })) },
  })
  expect(field('10X0.3: In')).toBeNull()
  expect(field('LAIN: To printing').disabled).toBe(true)
  await type(field('10X0.3: To printing'), '4')
  await type(field('CAT, ink (kg)'), 'x')
  await click(button('Save for now'))
  expect(site.calls.some((call) => call.method === 'PATCH')).toBe(false)
  await type(field('CAT, ink (kg)'), '1.5')
  await click(button('Save for now'))
  expect(site.calls.find((call) => call.method === 'PATCH')!.body).toMatchObject({
    entries: [{ product_id: roll.id, out: '10', out_other: '4', out_reason: 'sablon' }], inks: { before: { ink_kg: '0', thinner_l: '0' }, after: { ink_kg: '1.5', thinner_l: '0' } },
  })
})

it('«Работы не было» отмечается только после подтверждения с этапом и датой', async () => {
  const site = await openStage('lem', [size('10X20')], { api: { [put('lem')]: () => json(day([], { stages: stages({ lem: 'none' }) })) } })
  await click(button('No work'))
  const dialog = document.querySelector<HTMLElement>('.v-dialog')!
  expect(dialog.textContent).toMatch(/No work\?.*Mesin Lem · Tuesday, March 10, 2026/)
  expect(marks(site)).toEqual([])
  await click(button('No work', dialog))
  expect(marks(site)).toEqual([['lem', 'none']])
  expect(text()).toContain('Marked: no work')
  await until(() => expect(focused().textContent).toContain('Next: '))
})

it('Enter ведёт к следующему числу мимо «Подробнее», Shift+Enter — обратно', async () => {
  await openStage('raw', [item('A'), item('B')])
  const press = (shiftKey = false) => focused().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, shiftKey }))
  field('A: In').focus()
  press()
  expect(focused()).toBe(field('A: Out'))
  press()
  expect(focused()).toBe(field('B: In'))
  press(true)
  expect(focused()).toBe(field('A: Out'))
})

it('краску находит поиск, а фильтр заполненных показывает только внесённую', async () => {
  await openStage('sablon', [item('10X0.3', { kind: 'roll' })], { change: { inks: { ink_kg: '2', thinner_l: '0' } } })
  await type(field('Search'), 'thinner')
  expect(field('TINER, thinner (litres)')).toBeTruthy()
  expect(field('CAT, ink (kg)')).toBeNull()
  expect(text()).not.toContain('Nothing found')
  await type(field('Search'), '')
  await click(field('Only with data'))
  expect(field('CAT, ink (kg)')).toBeTruthy()
  expect(field('TINER, thinner (litres)')).toBeNull()
})

it('дата и этап остаются в верхней панели', async () => {
  await openStage('lem', [size('10X20')])
  expect(document.querySelector('.v-app-bar')!.textContent).toMatch(/Tue, Mar 10.* · Mesin Lem/)
})
