import type { Day, DayProduct } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { day, entry, item, size, TODAY, type } from '../../../test/days.ts'
import { budi, button, click, dewi, json, openSite, text } from '../../../test/site.ts'

const GET = `GET /v1/days/${TODAY}`
const PATCH = `PATCH /v1/days/${TODAY}`
type Api = NonNullable<NonNullable<Parameters<typeof openSite>[0]>['api']>
const rejected = (code: string, items: object[]) => json({ error: { code, items } }, 409)
const open = (products: DayProduct[], options: { me?: object; width?: number; api?: Api; change?: Partial<Day>; transitions?: boolean } = {}) =>
  openSite({
    path: `/days/${TODAY}/all`, width: options.width ?? 1280, transitions: options.transitions ?? false,
    api: {
      [`GET /v1/days?from=${TODAY}&to=${TODAY}`]: () => json({ today: TODAY, first_open: null, days: [] }),
      'GET /v1/me': () => json(options.me ?? budi), [GET]: () => json(day(products, options.change)), ...options.api },
  })
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const row = (name: string) => [...document.querySelectorAll<HTMLElement>('main tbody tr, main .v-list-item')].find((found) => found.textContent!.includes(name))!
/** Остаток: на компьютере — своя колонка, на телефоне — после слова Saldo или Balance. */
const closing = (name: string) => row(name).querySelector('td:nth-child(5)')?.textContent!.trim() ?? /(?:Saldo|Balance)\s+([\d—]\S*)/.exec(row(name).textContent!)?.[1]
const dialog = () => [...document.querySelectorAll<HTMLElement>('.v-dialog')].filter((found) => getComputedStyle(found).display !== 'none').at(-1)
const blur = async (input: HTMLInputElement) => { input.dispatchEvent(new Event('blur')); await flushPromises() }
/** Что читалка экрана скажет о поле после его названия. */
const described = (input: HTMLInputElement) => (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => {
  const found = document.querySelectorAll(`[id="${id}"]`)
  if (found.length !== 1) throw new Error(`Элементов с id ${id}: ${found.length}`)
  return found[0]!.textContent!.trim()
}).join(' | ')
type Site = Awaited<ReturnType<typeof open>>
const sent = (site: Site) => site.calls.filter((call) => call.method === 'PATCH').map((call) => call.body as any)

const HEIGHT = window.innerHeight
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: HEIGHT })
})

it.each([1280, 390])('вносим приход и расход, остаток меняется, день сохраняется (ширина %i)', async (width) => {
  const biji = item('BIJI', { opening: '10' })
  const site = await open([biji], { width, api: { [PATCH]: () => json(day([{ ...biji, entry: entry({ in: '1500', out: '36.3' }) }], { updated_at: '2026-03-10T07:20:00.000Z', updated_by: 'Budi Santoso' })) } })
  expect(text()).toContain(width === 390 ? 'Tue, Mar 10' : 'Tuesday, March 10, 2026')
  expect(button('Save').disabled).toBe(true)
  await type(field('BIJI: In'), '1.500')
  await type(field('BIJI: Out'), '36,3')
  expect(row('BIJI').textContent).toContain('1,473.7')
  await blur(field('BIJI: In'))
  // Работник видит, как его поняли, ещё до сохранения.
  expect(field('BIJI: In').value).toBe('1,500')
  expect(text()).toContain('Items changed: 1')
  await click(button('Save'))
  expect(sent(site)[0].entries).toEqual([expect.objectContaining({ product_id: biji.id, in: '1500', out: '36.3' })])
  expect(text()).toContain('Day saved')
  expect(text()).toContain('Last changed by Budi Santoso')
  expect(button('Save').disabled).toBe(true)
})

it('на индонезийском слова из файлов и запятая в дробях', async () => {
  await open([item('BIJI', { opening: '1234.5' })], { me: { ...budi, locale: 'id' } })
  expect(row('BIJI').textContent).toContain('1.234,5')
  for (const word of ['Masuk', 'Keluar', 'Saldo']) expect(text()).toContain(word)
})

it.each([1280, 390])('размеры: видны внесённые, остальные находит поиск (ширина %i)', async (width) => {
  await open([size('10X20', { entry: entry({ in: '25' }) }), size('12X25'), size('8X15')], { width })
  expect(row('10X20')).toBeTruthy()
  expect(row('12X25')).toBeUndefined()
  await type(field('Search'), '12х25')
  expect(row('12X25')).toBeTruthy()
  await type(field('12X25: In'), '50')
  await type(field('Search'), '')
  expect(row('12X25')).toBeTruthy()
  await click(button('Show all: 3'))
  expect(row('8X15')).toBeTruthy()
})

it('на телефоне у размеров кнопки −25 и +25 под последним полем, ниже нуля не уходят', async () => {
  await open([size('10X20', { entry: entry({ in: '30' }) })], { width: 390 })
  expect(document.querySelector('[aria-label="10X20: In +25"]')).toBeNull()
  field('10X20: In').dispatchEvent(new Event('focus'))
  await flushPromises()
  // Пока касание не закончилось, кнопок ещё нет: иначе строки сдвинулись бы под пальцем.
  expect(document.querySelector('[aria-label="10X20: In +25"]')).toBeNull()
  await new Promise(requestAnimationFrame)
  await blur(field('10X20: In'))
  expect(document.querySelector('[aria-label="10X20: Out +25"]')).toBeNull()
  await click(button('10X20: In +25'))
  expect(field('10X20: In').value).toBe('55')
  for (let i = 0; i < 3; i++) await click(button('10X20: In −25'))
  expect(field('10X20: In').value).toBe('')
})

it.each([0, 500])('на телефоне поле остаётся под пальцем, когда кнопки ±25 уходят из строки выше (страница прокручена на %i)', async (scrolled) => {
  await open([size('10X20', { entry: entry({ in: '30' }) }), size('12X25', { entry: entry({ in: '30' }) })], { width: 390 })
  // jsdom не считает размеры: над вторым полем только кнопки первой строки и свободное место списка.
  let scroll = scrolled
  vi.spyOn(window, 'scrollBy').mockImplementation(((_: number, y: number) => { scroll = Math.max(0, scroll + y) }) as typeof window.scrollBy)
  const second = field('12X25: In')
  const top = () => 1000 - scroll + (document.querySelector('[aria-label="10X20: In +25"]') ? 52 : 0)
    + [...document.querySelectorAll<HTMLElement>('main .v-list > div')].reduce((sum, found) => sum + (Number.parseFloat(found.style.height) || 0), 0)
  second.getBoundingClientRect = () => ({ top: top() }) as DOMRect
  const touch = async (input: HTMLInputElement) => {
    input.dispatchEvent(new Event('focus'))
    await new Promise(requestAnimationFrame)
    await flushPromises()
  }
  await touch(field('10X20: In'))
  const before = top()
  await touch(second)
  expect(button('12X25: In +25')).toBeTruthy()
  expect(top()).toBe(before)
  // Список стал другим: место над ним больше не нужно.
  await type(field('Search'), '12X25')
  expect(top()).toBe(1000 - scroll)
})

it.each([[1000, 'карточки'], [1280, 'таблица']])('на ширине %i — %s: в узкой таблице не видно чисел в полях', async (width, view) => {
  await open([item('BIJI')], { width })
  expect(document.querySelector('main tbody') ? 'таблица' : 'карточки').toBe(view)
})

it('возврат и другой расход — в «Подробнее»', async () => {
  const biji = item('BIJI', { opening: '100' })
  const site = await open([biji], { api: { [PATCH]: () => json(day([biji])) } })
  await type(field('BIJI: In'), '10')
  await type(field('BIJI: Out'), '5')
  await click(button('BIJI: Details'))
  await type(field('Returned by buyers'), '3')
  await type(field('Other out'), '2')
  expect(dialog()!.textContent).toContain('needs a reason')
  const select = site.page.findAllComponents({ name: 'VSelect' }).find((found) => found.props('label') === 'Reason')!
  expect(select.props('items').map((option: { value: string }) => option.value)).toEqual(['longsong', 'remelt', 'other'])
  select.vm.$emit('update:modelValue', 'remelt')
  await flushPromises()
  expect(dialog()!.textContent).not.toContain('needs a reason')
  await click(button('Done'))
  expect(row('BIJI').textContent).toContain('Returned by buyers: 3')
  expect(row('BIJI').textContent).toContain('Remelted: 2')
  await click(button('Save'))
  expect(sent(site)[0].entries[0]).toMatchObject({ in: '10', returned: '3', out: '5', out_other: '2', out_reason: 'remelt' })
})

it('прежняя причина «брак» видна у старой записи, но для новых её нет', async () => {
  const site = await open([item('BIJI', { opening: '100', entry: entry({ out: '5', out_other: '2', out_reason: 'defect' }) })])
  await click(button('BIJI: Details'))
  const select = site.page.findAllComponents({ name: 'VSelect' }).find((found) => found.props('label') === 'Reason')!
  const titles = () => select.props('items').map((option: { title: string }) => option.title)
  expect(titles()).toEqual(['Longsong', 'Remelted', 'Other', 'Defect (BS)'])
  select.vm.$emit('update:modelValue', 'longsong')
  await flushPromises()
  expect(titles()).toContain('Defect (BS)')
})

it('непонятное число: день не отправлен, неверная позиция на виду', async () => {
  const site = await open([size('10X20'), item('BIJI')])
  await type(field('BIJI: In'), 'abc')
  await type(field('Search'), '10X20')
  await click(button('Save'))
  expect(sent(site)).toHaveLength(0)
  expect(row('BIJI').textContent).toContain('Enter a number')
})

it('PP PACK: приход считается сам, его можно изменить и вернуть', async () => {
  await open([size('10X20 L', { entry: entry({ in: '10' }) }), item('PP PACK', { is_pp_pack: true, entry: entry({ in: '10', in_is_auto: true }) })])
  expect(row('PP PACK').textContent).toContain('Sum of L sizes')
  await type(field('10X20 L: In'), '12.5')
  expect(field('PP PACK: In').value).toBe('12.5')
  await type(field('PP PACK: In'), '12')
  expect(row('PP PACK').textContent).toContain('Sum of L sizes: 12.5')
  await click(button('Use this sum'))
  expect(field('PP PACK: In').value).toBe('12.5')
})

it('необычное число: вопрос, подтверждение и повтор', async () => {
  const biji = item('BIJI')
  const site = await open([biji], { api: { [PATCH]: () => rejected('CONFIRMATION_REQUIRED', [{ product_id: biji.id, code: 'UNUSUALLY_LARGE', column: 'in' }]) } })
  await type(field('BIJI: In'), '9000')
  expect(row('BIJI').textContent).toContain('Unusually large number')
  await click(button('Save'))
  expect(dialog()!.textContent).toMatch(/Check the numbers.*BIJI.*In.*9,000.*Unusually large number/s)
  await click(button('Fix'))
  expect(field('BIJI: In').value).toBe('9000')
  await click(button('Save'))
  site.handlers[PATCH] = () => json(day([biji]))
  await click(button('All correct'))
  expect(sent(site).at(-1).confirmed).toEqual([{ product_id: biji.id, code: 'UNUSUALLY_LARGE', column: 'in' }])
  expect(text()).toContain('Day saved')
})

it('не хватает остатка: работнику названы позиция и день, подтвердить нельзя', async () => {
  const biji = item('BIJI')
  await open([biji], { api: { [PATCH]: () => rejected('NOT_ENOUGH_STOCK', [{ product_id: biji.id, code: 'NOT_ENOUGH_STOCK', date: '2026-03-12' }]) } })
  await type(field('BIJI: Out'), '4')
  expect(row('BIJI').textContent).toContain('Short by 4')
  await click(button('Save'))
  expect(dialog()!.textContent).toMatch(/Not enough stock.*BIJI.*Thursday, March 12, 2026/s)
  expect([...dialog()!.querySelectorAll('button')].map((found) => found.textContent!.trim())).toEqual(['Fix'])
})

it('позицию успели скрыть: названа она, набранное остаётся', async () => {
  const [biji, roll] = [item('BIJI'), item('ROLL')]
  await open([biji, roll], { api: { [PATCH]: () => rejected('PRODUCT_HIDDEN', [{ product_id: roll.id, code: 'PRODUCT_HIDDEN' }]) } })
  await type(field('BIJI: In'), '4')
  await type(field('ROLL: In'), '5')
  await click(button('Save'))
  expect(text()).toContain('Hidden items: ROLL. Put the previous numbers back')
  expect(field('ROLL: In').value).toBe('5')
})

it('оба изменили одно число: видно чужое, выбор сохраняется', async () => {
  const biji = item('BIJI', { entry: entry({ in: '1' }) })
  const site = await open([biji], { api: { [PATCH]: () => rejected('VERSION_CONFLICT', [{ product_id: biji.id, code: 'VERSION_CONFLICT' }]) } })
  await type(field('BIJI: In'), '5')
  site.handlers[GET] = () => json(day([{ ...biji, entry: entry({ in: '6', version: 2 }) }]))
  await click(button('Save'))
  expect(dialog()!.textContent).toMatch(/Someone else changed.*BIJI.*Mine: 5.*Theirs: 6/s)
  site.handlers[PATCH] = () => json(day([{ ...biji, entry: entry({ in: '5', version: 3 }) }]))
  await click(button('Save the choice'))
  expect(sent(site).at(-1).entries).toEqual([expect.objectContaining({ in: '5', version: 2 })])
})

it('уход с несохранёнными числами спрашивает, после сохранения — нет', async () => {
  const site = await open([item('BIJI')])
  await click(button('Back to the list'))
  expect(site.path()).toBe(`/days/${TODAY}`)
  await site.router.push(`/days/${TODAY}/all`)
  await flushPromises()
  await type(field('BIJI: In'), '4')
  await click(button('Back to the list'))
  expect(site.path()).toBe(`/days/${TODAY}/all`)
  expect(dialog()!.textContent).toContain('Leave without saving?')
  await click(button('Cancel'))
  expect(field('BIJI: In').value).toBe('4')
  await click(button('Back to the list'))
  await click(button('Leave'))
  expect(site.path()).toBe(`/days/${TODAY}`)
})

it('закрытие вкладки с несохранёнными числами предупреждает', async () => {
  await open([item('BIJI')])
  const leave = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
  expect(leave()).toBe(false)
  await type(field('BIJI: In'), '4')
  expect(leave()).toBe(true)
})

it('закрытый день: причина вместо формы', async () => {
  await open([], { api: { [GET]: () => json({ error: { code: 'DAY_CLOSED' } }, 403) } })
  expect(text()).toContain('This day is closed for you.')
})

it('пересчёт склада показан у позиции', async () => {
  await open([item('BIJI', { opening: '10', count: '7' })])
  expect(row('BIJI').textContent).toContain('Stock count: 7')
})

const zero = { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
const HISTORY = `GET /v1/days/${TODAY}/history`

it.each([1280, 390])('история дня: кто, роль и что было → стало (ширина %i)', async (width) => {
  const biji = item('BIJI')
  await open([biji], {
    width, me: dewi,
    api: {
      [HISTORY]: () => json({
        imported: true, counts: [],
        changes: [
          { at: '2026-03-10T07:20:00.000Z', by: { name: 'Dewi', role: 'admin' }, inks: null, items: [
            { product_id: biji.id, name: 'BIJI', before: { ...zero, in: '7', out: '25' }, after: { ...zero, in: '7', out: '250', out_other: '10', out_reason: 'defect' }, confirmed: ['UNUSUALLY_LARGE'] },
            { product_id: 'x', name: 'PP PACK', before: zero, after: { ...zero, in: '40', in_is_auto: true }, confirmed: [] },
          ] },
        ],
      }),
    },
  })
  await click(button('History'))
  const shown = dialog()!.textContent!.replace(/\s+/g, ' ')
  expect(shown).toMatch(/Dewi.*Administrator/)
  expect(shown).toContain('Out: 25 → 250')
  expect(shown).toContain('Other out: 0 → 10')
  expect(shown).toContain('Reason: Defect')
  expect(shown).toContain('Confirmed: Unusually large number')
  expect(shown).toMatch(/In: 0 → 40.*calculated by the system/)
  expect(shown).not.toContain('In: 7')
  expect(shown).toContain('From Excel')
})

it('история одной позиции открывается из «Подробнее»; пустая так и говорит', async () => {
  const biji = item('BIJI')
  const site = await open([biji], { api: { [`${HISTORY}?product_id=${biji.id}`]: () => json({ imported: false, counts: [], changes: [] }) } })
  await click(button('BIJI: Details'))
  await click(button('History', dialog()))
  expect(site.calls.at(-1)!.path).toContain(`product_id=${biji.id}`)
  expect(dialog()!.textContent).toContain('No changes yet')
})

it('выход из системы с несохранёнными числами тоже спрашивает', async () => {
  const site = await open([item('BIJI')])
  await type(field('BIJI: In'), '4')
  await click(button('Sign out'))
  expect(dialog()!.textContent).toContain('Leave without saving?')
  await click(button('Cancel'))
  expect(site.auth.signOut).not.toHaveBeenCalled()
  expect(field('BIJI: In').value).toBe('4')
  await click(button('Sign out'))
  await click(button('Leave'))
  expect(site.path()).toBe('/login')
})

it('вход устарел при сохранении: числа на месте, после входа в другой вкладке день сохраняется', async () => {
  const biji = item('BIJI')
  const site = await open([biji], { api: { [PATCH]: () => json({ error: { code: 'UNAUTHENTICATED' } }, 401) } })
  await type(field('BIJI: In'), '4')
  await click(button('Save'))
  expect(dialog()!.textContent).toContain('Sign in again')
  await click(button('Cancel'))
  expect(site.path()).toBe(`/days/${TODAY}/all`)
  expect(field('BIJI: In').value).toBe('4')
  site.handlers[PATCH] = () => json(day([biji]))
  await click(button('Save'))
  expect(text()).toContain('Day saved')
})

it('доступ закрыт: форма уходит без вопроса', async () => {
  const site = await open([item('BIJI')], { api: { [PATCH]: () => json({ error: { code: 'ACCESS_NOT_ALLOWED' } }, 403) } })
  await type(field('BIJI: In'), '4')
  await click(button('Save'))
  expect(site.path()).toBe('/denied')
})

it('двойное нажатие отправляет день один раз', async () => {
  const biji = item('BIJI')
  const site = await open([biji], { api: { [PATCH]: () => json(day([biji])) } })
  await type(field('BIJI: In'), '4')
  const save = button('Save')
  save.click()
  save.click()
  await flushPromises()
  expect(sent(site)).toHaveLength(1)
})

it('переход сразу на другой день тоже спрашивает', async () => {
  const site = await open([item('BIJI')], { api: { 'GET /v1/days/2026-03-09': () => json(day([item('OTHER')], { date: '2026-03-09' })) } })
  await type(field('BIJI: In'), '4')
  void site.router.push('/days/2026-03-09/all')
  await flushPromises()
  expect(dialog()!.textContent).toContain('Leave without saving?')
  await click(button('Leave'))
  expect(text()).toContain('Monday, March 9, 2026')
  expect(field('OTHER: In')).toBeTruthy()
})

it('прошедший день отмечен, в том числе если полночь наступила при открытой форме', async () => {
  await open([item('BIJI')], { api: { 'GET /v1/days': () => json({ today: '2026-03-11', first_open: null, days: [] }) } })
  expect(text()).not.toContain('Not today')
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(text()).toContain('Not today')
})

it('на телефоне после повтора загрузки первый раздел открыт', async () => {
  const site = await open([], { width: 390, api: { [GET]: () => json({ error: { code: 'INTERNAL_ERROR' } }, 500) } })
  site.handlers[GET] = () => json(day([item('BIJI')]))
  await click(button('Try again'))
  expect(field('BIJI: In')).toBeTruthy()
})

it.each(['', '/all', '/lem'])('несуществующая дата в адресе ведёт к списку дней (%s)', async (end) => {
  const site = await openSite({ path: `/days/2026-13-45${end}` })
  expect(site.path()).toBe('/days')
})

it('в истории видно, что автоматический приход заменили вручную тем же числом', async () => {
  const pack = item('PP PACK', { is_pp_pack: true })
  await open([pack], { api: { [HISTORY]: () => json({ imported: false, counts: [], changes: [{ at: '2026-03-10T07:20:00.000Z', by: { name: 'Budi', role: 'worker' }, inks: null, items: [
    { product_id: pack.id, name: 'PP PACK', before: { ...zero, in: '40', in_is_auto: true }, after: { ...zero, in: '40' }, confirmed: [] },
  ] }] }) } })
  await click(button('History'))
  expect(dialog()!.textContent).toContain('In: entered by hand')
})

const LONG = 'Produk contoh dengan nama yang sangat panjang ukuran 25X35 warna campuran'
it.each([
  { width: 390, locale: 'id', kg: '5', unit: 'Kemasan · 5 kg/kemasan', words: ['Masuk', 'Keluar', 'Simpan'] },
  { width: 1280, locale: 'id', kg: '12.5', unit: 'Kemasan · 12,5 kg/kemasan', words: ['Masuk', 'Keluar', 'Simpan'] },
  { width: 390, locale: 'en', kg: '12.5', unit: 'Packs · 12.5 kg/pack', words: ['In', 'Out', 'Save'] },
  { width: 1280, locale: 'en', kg: null, unit: 'Packs', words: ['In', 'Out', 'Save'] },
])('единица видна в строке и связана с полем, упаковки не умножаются на вес ($width, $locale, $kg)', async ({ width, locale, kg, unit, words }) => {
  const packs = item(LONG, { unit: 'pack', kg_per_pack: kg, opening: '3' })
  const kilos = item('BIJI', { opening: '3' })
  const site = await open([packs, kilos], { width, me: { ...budi, locale }, api: { [PATCH]: () => json(day([packs, kilos])) } })
  const [into, out, save] = words as [string, string, string]
  for (const [name, text] of [[LONG, unit], ['BIJI', locale === 'id' ? 'Kilogram' : 'Kilograms']] as const) {
    expect(row(name).textContent).toContain(text)
    await type(field(`${name}: ${into}`), '10')
    await type(field(`${name}: ${out}`), '4')
    expect(described(field(`${name}: ${into}`))).toBe(text)
    expect(described(field(`${name}: ${out}`))).toBe(text)
    expect(closing(name)).toBe('9')
  }
  await click(button(save))
  expect(sent(site)[0].entries).toEqual([packs, kilos].map(({ id }) => expect.objectContaining({ product_id: id, in: '10', out: '4' })))
})

it.each([1280, 390])('ошибка и предупреждение читаются вместе с единицей, в том числе после повторного раскрытия раздела (ширина %i)', async (width) => {
  await open([item('BIJI', { unit: 'pack', kg_per_pack: '5' })], { width })
  await type(field('BIJI: In'), 'abc')
  await type(field('BIJI: Out'), '9000')
  const check = () => {
    expect(described(field('BIJI: In'))).toMatch(/^Packs · 5 kg\/pack \| Enter a number/)
    expect(described(field('BIJI: Out'))).toBe('Packs · 5 kg/pack')
  }
  check()
  await type(field('BIJI: In'), '9000')
  expect(described(field('BIJI: In'))).toMatch(/^Packs · 5 kg\/pack \| Unusually large number/)
  await type(field('BIJI: In'), 'abc')
  const title = document.querySelector<HTMLElement>('.v-expansion-panel-title')!
  await click(title)
  await click(title)
  check()
})

it.each([1280, 390])('поле названо позицией и направлением: подпись «In» их не заменяет (ширина %i)', async (width) => {
  await open([item('BIJI')], { width })
  // aria-labelledby сильнее aria-label, а Vuetify ставит его сам.
  for (const label of ['BIJI: In', 'BIJI: Out']) expect(field(label).getAttribute('aria-labelledby')).toBeNull()
})

it('в «Подробнее» видны полное название и единица, у полей прочитаны единица и подсказка', async () => {
  await open([item(LONG, { unit: 'pack', kg_per_pack: '5' })])
  await click(button(`${LONG}: Details`))
  expect(dialog()!.textContent).toMatch(new RegExp(`${LONG}.*Packs · 5 kg/pack`, 's'))
  expect(described(field('Returned by buyers'))).toBe('Packs · 5 kg/pack | Part of In')
})

it.each([1280, 390])('изменённые строки отмечены; скрытая поиском тоже сохраняется, при ошибке сети отметки остаются (ширина %i)', async (width) => {
  const [a, b, c] = [item('BIJI', { entry: entry({ in: '5' }) }), item('ROLL'), item('SISA', { entry: entry({ in: '7' }) })]
  const site = await open([a, b, c], { width, api: { [PATCH]: () => { throw new TypeError('offline') } } })
  const marked = () => ['BIJI', 'ROLL', 'SISA'].filter((name) => row(name)?.textContent!.includes('Changed'))
  // Заполнено — ещё не значит изменено.
  expect(marked()).toEqual([])
  await type(field('BIJI: In'), '6')
  await type(field('ROLL: Out'), '0')
  expect(marked()).toEqual(['BIJI'])
  await type(field('ROLL: In'), '8')
  expect(marked()).toEqual(['BIJI', 'ROLL'])
  await type(field('BIJI: In'), '5')
  expect(marked()).toEqual(['ROLL'])
  await type(field('BIJI: In'), '6')

  await type(field('Search'), 'ROLL')
  expect(row('BIJI')).toBeUndefined()
  expect(text()).toContain('Items changed: 2')
  await click(button('Save'))
  expect(text()).toContain('Cannot reach the server')
  await type(field('Search'), '')
  expect(marked()).toEqual(['BIJI', 'ROLL'])

  await type(field('Search'), 'ROLL')
  site.handlers[PATCH] = () => json(day([{ ...a, entry: entry({ in: '6', version: 2 }) }, { ...b, entry: entry({ in: '8' }) }, c]))
  await click(button('Save'))
  expect(sent(site)).toHaveLength(2)
  expect(sent(site)[1].entries).toEqual([expect.objectContaining({ product_id: a.id, in: '6' }), expect.objectContaining({ product_id: b.id, in: '8' })])
  await type(field('Search'), '')
  expect(marked()).toEqual([])
})

it('автоматический приход PP PACK не отмечен как изменённый', async () => {
  await open([size('10X20 L', { entry: entry({ in: '10' }) }), item('PP PACK', { is_pp_pack: true, entry: entry({ in: '10', in_is_auto: true }) })])
  await type(field('10X20 L: In'), '12')
  expect(field('PP PACK: In').value).toBe('12')
  expect(row('10X20 L').textContent).toContain('Changed')
  expect(row('PP PACK').textContent).not.toContain('Changed')
  await type(field('PP PACK: Out'), '1')
  expect(row('PP PACK').textContent).toContain('Changed')
})

const focused = () => document.activeElement as HTMLElement
/** Ждёт перехода к полю: он занимает несколько кадров. */
const until = (check: () => void) => vi.waitFor(check, { timeout: 2000 })
const panels = () => [...document.querySelectorAll<HTMLElement>('.v-expansion-panel-title')]
const openPanels = () => panels().filter((title) => title.getAttribute('aria-expanded') === 'true').map((title) => title.querySelector('.text-title-medium')!.textContent)

it.each([1280, 390])('ошибка в 55-й позиции раздела, скрытая поиском: «Сохранить» ведёт к ней, день не отправлен (ширина %i)', async (width) => {
  const sizes = Array.from({ length: 60 }, (_, i) => size(`${10 + i}X99`, { entry: entry({ in: '5' }) }))
  const site = await open([...sizes, item('BIJI')], { width })
  expect(field('64X99: In')).toBeNull()
  await type(field('Search'), '64X99')
  await type(field('64X99: Out'), '4,,5')
  await type(field('Search'), 'BIJI')
  await click(button('Save'))
  await until(() => expect(focused()).toBe(field('64X99: Out')))
  expect(row('64X99').textContent).toContain('Enter a number')
  expect(field('Search').value).toBe('')
  expect(sent(site)).toHaveLength(0)
}, 30_000)

it('снят только мешающий фильтр: подходящий запрос остаётся', async () => {
  await open([item('BIJI'), item('ROLL')])
  await type(field('Search'), 'BI')
  await type(field('BIJI: In'), 'abc')
  await click(button('Save'))
  await until(() => expect(focused()).toBe(field('BIJI: In')))
  expect(field('Search').value).toBe('BI')
})

it('две ошибки в разных разделах: сначала первая по порядку формы, после исправления — следующая; набор не прерывается', async () => {
  const site = await open([item('SISA', { kind: 'waste' }), item('ROLL', { kind: 'semi' }), item('BIJI')], { width: 390, api: { [PATCH]: () => json(day([])) } })
  await click(panels()[1]!)
  await click(panels()[2]!)
  await type(field('SISA: In'), 'x')
  await type(field('ROLL: Out'), 'y')
  await click(panels()[1]!)
  await click(panels()[2]!)
  expect(openPanels()).toEqual(['Raw material'])
  await click(button('Save'))
  await until(() => expect(focused()).toBe(field('ROLL: Out')))
  expect(text()).toContain('Fields to check: 2')
  expect(openPanels()).toEqual(['Raw material', 'Semi-finished'])
  expect(panels().map((title) => title.textContent!.includes('Errors: 1'))).toEqual([false, true, true])

  await type(field('ROLL: Out'), '')
  field('BIJI: In').focus()
  await type(field('BIJI: In'), '3')
  await new Promise(requestAnimationFrame)
  expect(focused()).toBe(field('BIJI: In'))

  await click(button('Save'))
  await until(() => expect(focused()).toBe(field('SISA: In')))
  expect(text()).toContain('Fields to check: 1')
  expect(sent(site)).toHaveLength(0)
  await type(field('SISA: In'), '')
  await click(button('Save'))
  expect(sent(site)).toHaveLength(1)
})

it.each([
  ['Returned by buyers', 'abc'],
  ['Other out', '1,,2'],
])('ошибка внутри «Подробнее» (%s): открыт диалог, фокус в этом поле, после закрытия — на кнопке позиции', async (label, wrong) => {
  await open([item('BIJI', { opening: '100' }), item('ROLL')], { transitions: true })
  await click(button('BIJI: Details'))
  await type(field(label), wrong)
  await click(button('Done'))
  await type(field('Search'), 'ROLL')
  await click(button('Save'))
  await until(() => expect(focused()).toBe(field(label)))
  expect(dialog()!.textContent).toContain('BIJI')
  await click(button('Done'))
  await until(() => expect(focused()).toBe(button('BIJI: Details')))
})

it('нет причины другого расхода: открыт диалог, фокус на выборе причины, рядом объяснение', async () => {
  await open([item('BIJI', { opening: '100' })], { transitions: true })
  await type(field('BIJI: Out'), '5')
  await click(button('BIJI: Details'))
  await type(field('Other out'), '2')
  await click(button('Done'))
  expect(row('BIJI').textContent).toContain('Other out needs a reason')
  await click(button('Save'))
  await until(() => expect(focused().closest('.v-select')).toBeTruthy())
  expect(focused().closest('.v-select')!.textContent).toContain('Other out needs a reason')
})

it('возврат больше прихода: неясно, какое поле неверно, поэтому видна строка с объяснением, фокус на «Подробнее»', async () => {
  await open([item('BIJI')], { transitions: true })
  await type(field('BIJI: In'), '1')
  await click(button('BIJI: Details'))
  await type(field('Returned by buyers'), '2')
  await click(button('Done'))
  await until(() => expect(focused()).toBe(button('BIJI: Details')))
  field('Search').focus()
  await click(button('Save'))
  await until(() => expect(focused()).toBe(button('BIJI: Details')))
  expect(row('BIJI').textContent).toContain('Returns cannot exceed In')
  expect(dialog()).toBeUndefined()
})

it('«Исправить» ведёт к полю, о котором спросил сервер; закрытие без подтверждения ничего не сохраняет', async () => {
  const [biji, roll] = [item('BIJI'), item('ROLL', { kind: 'semi' })]
  const site = await open([biji, roll], { width: 390, api: { [PATCH]: () => rejected('CONFIRMATION_REQUIRED', [{ product_id: roll.id, code: 'UNUSUALLY_LARGE', column: 'out' }]) } })
  await type(field('Search'), 'ROLL')
  await type(field('ROLL: Out'), '9000')
  await type(field('Search'), 'BIJI')
  await type(field('BIJI: In'), '3')
  await click(button('Save'))
  await click(button('Fix'))
  await until(() => expect(focused()).toBe(field('ROLL: Out')))
  expect(field('ROLL: Out').value).toBe('9000')
  await type(field('Search'), '')
  expect(field('BIJI: In').value).toBe('3')
  expect(sent(site)).toHaveLength(1)
})

it('нехватка на другую дату: «Исправить» показывает позицию открытого дня и никуда не уходит', async () => {
  const [biji, roll] = [item('BIJI'), item('ROLL')]
  const site = await open([biji, roll], { api: { [PATCH]: () => rejected('NOT_ENOUGH_STOCK', [{ product_id: roll.id, code: 'NOT_ENOUGH_STOCK', date: '2026-03-12' }]) } })
  await type(field('ROLL: Out'), '4')
  await type(field('Search'), 'BIJI')
  await click(button('Save'))
  expect(dialog()!.textContent).toContain('Thursday, March 12, 2026')
  await click(button('Fix'))
  await until(() => expect(focused()).toBe(button('ROLL: Details')))
  expect(site.path()).toBe(`/days/${TODAY}/all`)
  expect(sent(site)).toHaveLength(1)
})

it('после поиска раскрыты те же разделы, что и до него', async () => {
  await open([item('BIJI'), item('ROLL', { kind: 'semi' }), item('SISA', { kind: 'waste' })], { width: 390 })
  await click(panels()[2]!)
  expect(openPanels()).toEqual(['Raw material', 'Waste'])
  await type(field('Search'), 'ROLL')
  expect(openPanels()).toEqual(['Semi-finished'])
  await click(panels()[0]!)
  await type(field('Search'), '')
  expect(openPanels()).toEqual(['Raw material', 'Waste'])
})

it('пусто из-за фильтра: предложено снять его, запрос остаётся, администратор ни при чём', async () => {
  await open([item('BIJI'), item('ROLL')])
  await click(field('Only with data'))
  expect(text()).toContain('No items with data')
  expect(document.querySelector('main')!.textContent).not.toContain('ask an administrator')
  await type(field('Search'), 'BI')
  expect(text()).toContain('No matching items with data')
  await click(button('Show all items'))
  expect(focused()).toBe(field('Only with data'))
  expect(field('Search').value).toBe('BI')
  expect(row('BIJI')).toBeTruthy()
  expect(row('ROLL')).toBeUndefined()
})

it('запрос ничего не нашёл: можно очистить его или обратиться к администратору', async () => {
  await open([item('BIJI')])
  await type(field('Search'), 'ZZZ')
  expect(text()).toContain('Nothing found')
  expect(text()).toContain('ask an administrator')
  await click(button('Clear search'))
  expect(focused()).toBe(field('Search'))
  expect(row('BIJI')).toBeTruthy()
})

it.each([[390, 844, true], [844, 390, false], [1280, 900, false]])('строка поиска закреплена только на телефоне с достаточной высотой (%i × %i)', async (width, height, fixed) => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
  await open([item('BIJI')], { width })
  expect(field('Search').closest('.position-sticky') !== null).toBe(fixed)
})

it('окно «Подробнее» закрыли клавишей Escape: фокус снова на кнопке, которая его открыла', async () => {
  await open([item('BIJI'), item('ROLL')])
  await click(button('ROLL: Details'))
  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await until(() => expect(focused()).toBe(button('ROLL: Details')))
  expect(dialog()).toBeUndefined()
})

it('вопрос сервера закрыли клавишей Escape: ничего не отправлено, поиск и числа на месте, фокус на «Сохранить»', async () => {
  const roll = item('ROLL')
  const site = await open([item('BIJI'), roll], { api: { [PATCH]: () => rejected('CONFIRMATION_REQUIRED', [{ product_id: roll.id, code: 'UNUSUALLY_LARGE', column: 'in' }]) } })
  await type(field('ROLL: In'), '9000')
  await type(field('Search'), 'BIJI')
  await click(button('Save'))
  await new Promise((resolve) => setTimeout(resolve))
  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await until(() => expect(dialog()!.classList).not.toContain('v-overlay--active'))
  expect(focused()).toBe(button('Save'))
  expect(field('Search').value).toBe('BIJI')
  expect(sent(site)).toHaveLength(1)
  await type(field('Search'), '')
  expect(field('ROLL: In').value).toBe('9000')
})

it('искать начали из середины списка: результаты показаны с начала', async () => {
  await open([item('BIJI'), item('ROLL')], { width: 390 })
  const top = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 500 } as DOMRect)
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
  await type(field('Search'), 'B')
  expect(scroll).not.toHaveBeenCalled()
  top.mockReturnValue({ top: -2000 } as DOMRect)
  await type(field('Search'), 'B ')
  expect(scroll).not.toHaveBeenCalled()
  await type(field('Search'), 'BI')
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' })
  expect((scroll.mock.contexts[0] as HTMLElement).textContent).toContain('BIJI')
})

const later = () => new Promise((resolve) => setTimeout(resolve, 150))
/** Ошибка в закрытом разделе и нажатие «Сохранить»: переход ждёт, пока раздел раскроется. */
async function jumping() {
  const site = await open([item('BIJI'), item('SISA', { kind: 'waste' })], { transitions: true })
  await type(field('SISA: In'), 'x')
  await click(panels()[1]!)
  button('Save').click()
  await nextTick()
  return site
}

it('человек сразу взялся за другое поле: переход отменён, фокус остаётся у него', async () => {
  await jumping()
  field('BIJI: In').focus()
  await later()
  expect(focused()).toBe(field('BIJI: In'))
})

it.each(['keydown', 'pointerdown'])('во время перехода нажали клавишу или коснулись экрана: переход отменён (%s)', async (type) => {
  await jumping()
  document.body.dispatchEvent(new Event(type, { bubbles: true }))
  await later()
  expect(focused()).not.toBe(field('SISA: In'))
})

it('во время перехода уходят со страницы: вопрос об уходе ничем не закрыт', async () => {
  const site = await open([item('BIJI')], { transitions: true })
  await type(field('BIJI: Out'), '5')
  await click(button('BIJI: Details'))
  await type(field('Other out'), '2')
  await click(button('Done'))
  button('Save').click()
  await nextTick()
  void site.router.push('/days')
  await later()
  expect(dialog()!.textContent).toContain('Leave')
  expect(field('Other out')).toBeNull()
})

it('фокус ждёт, пока раздел раскроется, а поле стоит посередине экрана', async () => {
  let open = () => {}
  class Moving { finished = new Promise<void>((resolve) => { open = resolve }) }
  vi.stubGlobal('CSSTransition', Moving)
  vi.spyOn(Element.prototype, 'getAnimations').mockImplementation(() => [new Moving() as unknown as Animation])
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
  await jumping()
  await later()
  expect(focused()).not.toBe(field('SISA: In'))
  open()
  await until(() => expect(focused()).toBe(field('SISA: In')))
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center' })
  expect((scroll.mock.contexts[0] as HTMLElement).contains(field('SISA: In'))).toBe(true)
})

it('место под панелями и закреплённым поиском занято: браузер не прокрутит туда поле; после ухода страницы запаса нет', async () => {
  const site = await open([item('BIJI')], { width: 390 })
  expect(document.documentElement.style.scrollPaddingBlock).toMatch(/^[1-9]\d*px [1-9]\d*px$/)
  expect(field('BIJI: In').closest('.under-search')).toBeTruthy()
  expect(field('Search').closest('.under-search')).toBeNull()
  await site.router.push('/days')
  await flushPromises()
  expect(document.documentElement.style.scrollPaddingBlock).toBe('')
})

it('клавиатура уменьшила экран во время поиска: поиск остаётся закреплён, пока в нём набирают', async () => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 })
  await open([item('BIJI')], { width: 360 })
  const pinned = () => field('Search').closest('.position-sticky') !== null
  const resize = async (height: number) => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
    window.dispatchEvent(new Event('resize'))
    await later()
  }
  field('Search').focus()
  await resize(360)
  expect(pinned()).toBe(true)
  field('Search').blur()
  await nextTick()
  expect(pinned()).toBe(false)
})

it('рулоны PP: короткий список, как у размеров, свои причины расхода и подсказка про общий запас BS', async () => {
  const roll = (name: string, change = {}) => item(name, { kind: 'roll', size_code: 'R3', ...change })
  const site = await open([
    roll('10X0.3', { opening: '100', entry: entry({ out: '30', out_other: '5', out_reason: 'sablon' }) }), roll('12X0.3'),
    item('BIJI PPF', { line: 'pp' }), item('BS PP BLOW', { kind: 'waste', line: 'pp' }),
  ])
  expect(panels().map((panel) => panel.textContent!.trim())).toEqual(['Roll PP sizesFilled: 1', 'PP materials', 'PP waste'])
  expect(field('10X0.3: Out')).toBeTruthy()
  expect(field('12X0.3: Out')).toBeNull()
  expect(document.querySelector('main')!.textContent).toContain('Plain BS (Blow, Lem, Longsong) is kept together')
  await click(button('10X0.3: Details'))
  const select = site.page.findAllComponents({ name: 'VSelect' }).find((found) => found.props('label') === 'Reason')!
  expect(select.props('items').map((option: { title: string }) => option.title)).toEqual(['Printing (sablon)', 'Defect (BS)', 'Other'])
})
