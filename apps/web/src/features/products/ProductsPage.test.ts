import type { Product } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { button, click, dewi, failure, found, json, openSite, press, text } from '../../../test/site.ts'

let nextId = 1
const product = (name: string, extra: Partial<Product> = {}): Product => ({
  id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
  kind: 'raw', name, line: null, unit: 'kg', kg_per_pack: null, size_code: null, is_pp_pack: false, status: 'active', has_entries: false, version: 3, ...extra,
})
const size = (name: string, code: string, extra: Partial<Product> = {}) => product(name, { kind: 'lem', size_code: code, ...extra })
const small = size('10X20', '103')
const biji = product('BIJI PPY', { has_entries: true })
const bungkus = product('FLEXIBLE BUNGKUS 3.0', { kind: 'finished', line: 'flexible', unit: 'pack', kg_per_pack: '3', has_entries: true })
const old = product('WARNA MEDIUM 3.1', { kind: 'finished', line: 'warna', unit: 'pack', kg_per_pack: '3.1', status: 'hidden' })
const LIST = 'GET /v1/products'
const POST = 'POST /v1/products'
const patch = (item: Product) => `PATCH /v1/products/${item.id}`

const open = (options: { api?: NonNullable<Parameters<typeof openSite>[0]['api']>; width?: number; products?: Product[]; locale?: 'en' | 'id' } = {}) =>
  openSite({
    path: '/products', width: options.width ?? 1280,
    api: {
      'GET /v1/me': () => json({ ...dewi, locale: options.locale ?? 'en' }),
      [LIST]: () => json({ products: options.products ?? [small, biji, bungkus, old] }), ...options.api,
    },
  })
type Site = Awaited<ReturnType<typeof open>>
const sent = (site: Site) => site.calls.filter((call) => call.method !== 'GET')

const rows = () => [...document.querySelectorAll<HTMLElement>('main tbody tr, main .v-list-item')]
const row = (name: string) => rows().find((item) => item.textContent?.includes(name))!
const names = () => rows().map((item) => ['10X20', 'BIJI PPY', 'FLEXIBLE BUNGKUS 3.0', 'WARNA MEDIUM 3.1'].find((name) => item.textContent?.includes(name)))
const buttons = () => [...document.querySelectorAll('main button')].map((item) => item.textContent!.trim())
const dialog = () => [...document.querySelectorAll<HTMLElement>('.v-dialog')].filter((item) => getComputedStyle(item).display !== 'none').at(-1)!
const input = (label: string) =>
  [...dialog().querySelectorAll('input')].find((item) => dialog().querySelector(`label[for="${item.id}"]`)?.textContent?.trim() === label)
async function fill(label: string, value: string) {
  const field = input(label)!
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
async function choose(site: Site, label: string, value: unknown) {
  const select = site.page.findAllComponents({ name: 'VSelect' }).find((item) => item.props('label') === label || item.find(`[aria-label="${label}"]`).exists())!
  select.vm.$emit('update:modelValue', value)
  await flushPromises()
}
const field = (label: string) => [...dialog().querySelectorAll<HTMLElement>('.v-input')].find((item) => item.textContent?.includes(label))!

it.each([1280, 390])('список показывает раздел, вес упаковки и код размера, скрытых нет (ширина %i)', async (width) => {
  await open({ width })
  expect(names()).toEqual(['10X20', 'BIJI PPY', 'FLEXIBLE BUNGKUS 3.0'])
  expect(row('10X20').textContent).toContain('103')
  expect(row('BIJI PPY').textContent).toContain('Raw material')
  expect(row('FLEXIBLE').textContent).toContain('Packs of 3 kg')
})

it.each([
  ['10х20', ['10X20']],
  ['10 * 20', ['10X20']],
  ['bungkus 3,0', ['FLEXIBLE BUNGKUS 3.0']],
  ['ppy', ['BIJI PPY']],
])('поиск «%s»', async (query, expected) => {
  const site = await open()
  await site.page.find('main input[type="text"]').setValue(query)
  expect(names()).toEqual(expected)
})

it('фильтр по разделу и сброс', async () => {
  const site = await open()
  await choose(site, 'Filter by section', 'waste')
  expect(text()).toContain('Nothing found')
  await click(button('Reset'))
  expect(names()).toHaveLength(3)
})

it('скрытые видны с переключателем, их можно вернуть', async () => {
  const site = await open({ api: { [patch(old)]: () => json({ ...old, status: 'active', version: 4 }) } })
  await site.page.find('main input[type="checkbox"]').setValue(true)
  expect(names()).toContain('WARNA MEDIUM 3.1')
  expect(row('WARNA MEDIUM').textContent).toContain('Hidden')
  await click(button('Edit', row('WARNA MEDIUM')))
  await click(button('Bring back', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, status: 'active' }])
  expect(row('WARNA MEDIUM').textContent).not.toContain('Hidden')
  expect(text()).toContain('Item is back in the form')
})

it('длинный список разбит на страницы, поиск возвращает на первую', async () => {
  const many = Array.from({ length: 120 }, (_, n) => size(`${n + 1}X500`, `${n + 1}3`))
  const site = await open({ products: many })
  expect(rows()).toHaveLength(50)
  site.page.findComponent({ name: 'VPagination' }).vm.$emit('update:modelValue', 3)
  await flushPromises()
  expect(rows()).toHaveLength(20)
  // Число — все найденные, а не только эта страница.
  expect(found()).toBe('120 items')
  await site.page.find('main input[type="text"]').setValue('X500')
  expect(rows()).toHaveLength(50)
  expect(rows()[0]!.textContent).toContain('1X500')
})

it.each([1280, 390])('число найденных учитывает поиск, раздел и скрытые (ширина %i)', async (width) => {
  const site = await open({ width })
  expect(found()).toBe('3 items')
  await site.page.find('main input[type="checkbox"]').setValue(true)
  expect(found()).toBe('4 items')
  await choose(site, 'Filter by section', 'finished')
  expect(found()).toBe('2 items')
  await site.page.find('main input[type="text"]').setValue('medium')
  expect(found()).toBe('1 item')
})

it('сброс с дальней страницы показывает первую', async () => {
  const many = Array.from({ length: 120 }, (_, n) => size(`${n + 1}X500`, `${n + 1}3`))
  const site = await open({ products: many })
  site.page.findComponent({ name: 'VPagination' }).vm.$emit('update:modelValue', 3)
  await flushPromises()
  await site.page.find('main input[type="text"]').setValue('нет такого')
  await click(button('Reset'))
  expect(rows()).toHaveLength(50)
  expect(rows()[0]!.textContent).toContain('1X500')
  expect(found()).toBe('120 items')
})

it('нашлись только скрытые: их можно показать, запрос остаётся', async () => {
  const site = await open()
  await site.page.find('main input[type="text"]').setValue('medium')
  expect(text()).toContain('Nothing found')
  await click(button('Show hidden'))
  expect(names()).toEqual(['WARNA MEDIUM 3.1'])
  expect(site.page.find<HTMLInputElement>('main input[type="text"]').element.value).toBe('medium')
})

it('все позиции скрыты и поиска нет: предложен показ скрытых, а не сброс', async () => {
  await open({ products: [old] })
  expect(buttons()).not.toContain('Reset')
  await click(button('Show hidden'))
  expect(names()).toEqual(['WARNA MEDIUM 3.1'])
})

it.each(['Enter', ' '])('на телефоне вся строка — одна кнопка, клавиша «%s» открывает одну форму', async (key) => {
  await open({ width: 390 })
  expect(row('BIJI').getAttribute('role')).toBe('button')
  expect(row('BIJI').tabIndex).toBe(0)
  expect(row('BIJI').querySelectorAll('button, a, input, [role=button]')).toHaveLength(0)
  await press(row('BIJI'), key)
  await press(row('BIJI'), key)
  expect(document.querySelectorAll('.v-dialog.v-overlay--active')).toHaveLength(1)
  expect(input('Name')!.value).toBe('BIJI PPY')
})

it.each([1280, 390])('после закрытия формы фокус возвращается туда, откуда её открыли (ширина %i)', async (width) => {
  await open({ width })
  const from = width === 390 ? row('BIJI') : button('Edit', row('BIJI'))
  from.focus()
  await click(from)
  // jsdom не переводит фокус в окно сам, в отличие от браузера.
  input('Name')!.focus()
  await click(button('Cancel', dialog()))
  expect(document.activeElement).toBe(from)
})

it('новый размер: код виден до отправки, уходят только раздел и название', async () => {
  const added = size('10X30X0.8 L', '108')
  const site = await open({ api: { [POST]: () => json(added, 201) } })
  site.handlers[LIST] = () => json({ products: [small, added, biji] })
  await click(button('Add'))
  await choose(site, 'Section', 'lem')
  await fill('Size', '10х30х0,8 l')
  expect(dialog().textContent).toContain('10X30X0.8 L, code 108')
  await click(button('Add', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ kind: 'lem', name: '10X30X0.8 L' }])
  expect(row('10X30X0.8 L')).toBeDefined()
  expect(text()).toContain('Item added')
})

it.each(['en', 'id'] as const)('готовая продукция: нужна линия, вес «5,35» уходит как 5.35 (%s)', async (locale) => {
  const words = {
    en: { add: 'Add', section: 'Section', name: 'Name', line: 'Processing line', needLine: 'Choose a line', packs: 'Packs', weight: 'Kilograms in one pack' },
    id: { add: 'Tambah', section: 'Bagian', name: 'Nama', line: 'Lini pengolahan', needLine: 'Pilih lini', packs: 'Kemasan', weight: 'Kilogram per kemasan' },
  }[locale]
  const site = await open({ locale, api: { [POST]: () => json(product('WARNA 6', { kind: 'finished' }), 201) } })
  await click(button(words.add))
  await choose(site, words.section, 'finished')
  await fill(words.name, 'WARNA 6')
  await click(button(words.add, dialog()))
  expect(field(words.line).textContent).toContain(words.needLine)
  expect(sent(site)).toEqual([])
  await choose(site, words.line, 'warna')
  await click(input(words.packs)!)
  await fill(words.weight, '5,35')
  await click(button(words.add, dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ kind: 'finished', name: 'WARNA 6', line: 'warna', unit: 'pack', kg_per_pack: '5.35' }])
})

it('неверный размер и пустой вес видны под полями, запроса нет', async () => {
  const site = await open()
  await click(button('Add'))
  await choose(site, 'Section', 'lem')
  await fill('Size', 'BIG')
  await click(button('Add', dialog()))
  expect(field('Size').textContent).toContain('Enter a size')
  await choose(site, 'Section', 'waste')
  await fill('Name', 'BS 2')
  await click(input('Packs')!)
  await fill('Name', ' ')
  await click(button('Add', dialog()))
  expect(field('Kilograms in one pack').textContent).toContain('Enter a number')
  expect(field('Name').textContent).toContain('Enter a name')
  expect(sent(site)).toEqual([])
})

it('название занято: текст под полем, введённое не потеряно', async () => {
  const site = await open({ api: { [POST]: () => failure('PRODUCT_ALREADY_EXISTS', 409, ['name']) } })
  await click(button('Add'))
  await choose(site, 'Section', 'raw')
  await fill('Name', 'biji ppy')
  await click(button('Add', dialog()))
  expect(field('Name').textContent).toContain('An item with this name already exists')
  expect(input('Name')!.value).toBe('biji ppy')
})

it('у позиции с записями заперто всё, кроме названия; уходит только изменённое', async () => {
  const site = await open({ api: { [patch(bungkus)]: () => json({ ...bungkus, name: 'FLEXIBLE 3', version: 4 }) } })
  await click(button('Edit', row('FLEXIBLE')))
  expect(dialog().textContent).toContain('This item already has records.')
  for (const label of ['Section', 'Processing line', 'Packs', 'Kilograms in one pack']) expect(input(label)!.disabled, label).toBe(true)
  expect(input('Name')!.disabled).toBe(false)
  await fill('Name', 'FLEXIBLE 3')
  await click(button('Save', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, name: 'FLEXIBLE 3' }])
  expect(text()).toContain('Changes saved')
})

it('без записей можно сменить раздел: лишние поля очищаются', async () => {
  const item = product('X', { kind: 'finished', line: 'warna', unit: 'pack', kg_per_pack: '3' })
  const site = await open({ products: [item], api: { [patch(item)]: () => json({ ...item, kind: 'raw', line: null, version: 4 }) } })
  await click(button('Edit'))
  await choose(site, 'Section', 'raw')
  await click(button('Save', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, kind: 'raw', line: null }])
})

it('у PP PACK кнопки «скрыть» нет', async () => {
  await open({ products: [product('PP PACK', { is_pp_pack: true })] })
  await click(button('Edit'))
  expect(dialog().textContent).not.toContain('Hide')
})

it('скрыть с остатком нельзя: причина видна в форме', async () => {
  const site = await open({ api: { [patch(biji)]: () => failure('PRODUCT_HAS_BALANCE', 409) } })
  await click(button('Edit', row('BIJI')))
  await click(button('Hide', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, status: 'hidden' }])
  expect(dialog().textContent).toContain('This item still has a balance.')
  expect(names()).toContain('BIJI PPY')
})

it('чужое изменение: список перечитан, форма показывает новые данные', async () => {
  const site = await open({ api: { [patch(biji)]: () => failure('VERSION_CONFLICT', 409) } })
  await click(button('Edit', row('BIJI')))
  await fill('Name', 'BIJI 2')
  site.handlers[LIST] = () => json({ products: [{ ...biji, name: 'BIJI BARU', version: 9 }] })
  await click(button('Save', dialog()))
  expect(dialog().textContent).toContain('Someone else has changed this record.')
  expect(input('Name')!.value).toBe('BIJI BARU')
})

it('список не загрузился: текст ошибки и кнопка повтора', async () => {
  const site = await open({ api: { [LIST]: () => Promise.reject(new TypeError('Failed to fetch')) } })
  expect(text()).toContain('Cannot reach the server.')
  site.handlers[LIST] = () => json({ products: [biji] })
  await click(button('Try again'))
  expect(row('BIJI')).toBeDefined()
})

it.each([['en', 'Edit', 'Kilograms in one pack', '5.35'], ['id', 'Ubah', 'Kilogram per kemasan', '5,35']] as const)(
  'вес после ухода с поля показан в записи языка (%s)',
  async (locale, edit, label, shown) => {
    await open({ locale, products: [product('X', { kind: 'finished', unit: 'pack', kg_per_pack: '3' })] })
    await click(button(edit))
    await fill(label, '05.35')
    input(label)!.dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(input(label)!.value).toBe(shown)
  },
)

it.each(['3.125', '3,125', '0'])('вес упаковки «%s» не сохраняется молча', async (weight) => {
  const site = await open()
  await click(button('Add'))
  await choose(site, 'Section', 'waste')
  await fill('Name', 'BS 2')
  await click(input('Packs')!)
  await fill('Kilograms in one pack', weight)
  await click(button('Add', dialog()))
  expect(field('Kilograms in one pack').textContent).toContain('from 0.01 to 999.99')
  expect(sent(site)).toEqual([])
})

it('сырьё стало готовой продукцией: линию нужно выбрать', async () => {
  const item = product('X')
  const site = await open({ products: [item] })
  await click(button('Edit'))
  await choose(site, 'Section', 'finished')
  await click(button('Save', dialog()))
  expect(field('Processing line').textContent).toContain('Choose a line')
  expect(sent(site)).toEqual([])
})

it('во время правки появилась первая запись: форма показывает сохранённый вес и причину', async () => {
  const item = product('X', { kind: 'finished', line: 'warna', unit: 'pack', kg_per_pack: '3' })
  const site = await open({ products: [item], api: { [patch(item)]: () => failure('PRODUCT_HAS_ENTRIES', 409, ['kg_per_pack']) } })
  await click(button('Edit'))
  await fill('Kilograms in one pack', '4')
  site.handlers[LIST] = () => json({ products: [{ ...item, has_entries: true }] })
  await click(button('Save', dialog()))
  expect(input('Kilograms in one pack')!.value).toBe('3')
  expect(field('Kilograms in one pack').textContent).toContain('already has records')
  site.handlers[patch(item)] = () => json({ ...item, name: 'Y', has_entries: true, version: 4 })
  await fill('Name', 'Y')
  await click(button('Save', dialog()))
  expect(sent(site).at(-1)!.body).toEqual({ version: 3, name: 'Y' })
})

it('«скрыть» не теряет правку названия', async () => {
  const site = await open({ api: { [patch(biji)]: () => json({ ...biji, name: 'BIJI 2', status: 'hidden', version: 4 }) } })
  await click(button('Edit', row('BIJI')))
  await fill('Name', 'BIJI 2')
  await click(button('Hide', dialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, name: 'BIJI 2', status: 'hidden' }])
})

it('после переименования позиция встаёт на новое место', async () => {
  const [first, second] = [size('10X20', '103'), size('12X20', '123')]
  const renamed = { ...second, name: '5X20', size_code: '53', version: 4 }
  const site = await open({ products: [first, second], api: { [patch(second)]: () => json(renamed) } })
  site.handlers[LIST] = () => json({ products: [renamed, first] })
  await click(button('Edit', row('12X20')))
  await fill('Size', '5X20')
  await click(button('Save', dialog()))
  expect(rows().map((item) => item.textContent!.includes('5X20'))).toEqual([true, false])
})

it('чужое изменение и пропала сеть: форма не обещает свежий список', async () => {
  const site = await open({ api: { [patch(biji)]: () => failure('VERSION_CONFLICT', 409) } })
  await click(button('Edit', row('BIJI')))
  await fill('Name', 'BIJI 2')
  site.handlers[LIST] = () => Promise.reject(new TypeError('Failed to fetch'))
  await click(button('Save', dialog()))
  expect(dialog().textContent).toContain('Cannot reach the server.')
})

it('чужое изменение и пропала сеть: прежний список остаётся под причиной', async () => {
  const site = await open({ api: { [patch(biji)]: () => failure('VERSION_CONFLICT', 409) } })
  await click(button('Edit', row('BIJI')))
  await fill('Name', 'BIJI 2')
  site.handlers[LIST] = () => Promise.reject(new TypeError('Failed to fetch'))
  await click(button('Save', dialog()))
  expect(document.querySelector('main')!.textContent).toContain('Cannot reach the server.')
  expect(names()).toEqual(['10X20', 'BIJI PPY', 'FLEXIBLE BUNGKUS 3.0'])
})

it('два быстрых нажатия отправляют один запрос', async () => {
  const site = await open({ api: { [POST]: () => json(product('BS 2', { kind: 'waste' }), 201) } })
  await click(button('Add'))
  await choose(site, 'Section', 'waste')
  await fill('Name', 'BS 2')
  const add = button('Add', dialog())
  add.click()
  add.click()
  await flushPromises()
  expect(sent(site)).toHaveLength(1)
})

it('позиции больше нет: форма закрыта и не превращается в «Новая позиция»', async () => {
  const site = await open({ api: { [patch(biji)]: () => failure('PRODUCT_NOT_FOUND', 404) } })
  await click(button('Edit', row('BIJI')))
  await fill('Name', 'BIJI 2')
  site.handlers[LIST] = () => json({ products: [small] })
  await click(button('Save', dialog()))
  expect(site.page.findComponent({ name: 'ProductFormDialog' }).props('modelValue')).toBe(false)
  expect(text()).toContain('Item not found')
})

it.each([1280, 390])('продукции ещё нет: сказано, откуда она появится, можно добавить, фильтров нет (ширина %i)', async (width) => {
  await open({ products: [], width })
  expect(text()).toContain('No items yet')
  expect(text()).toContain('Excel')
  expect(buttons()).not.toContain('Reset')
  expect(document.querySelector('main input')).toBeNull()
  await click(button('Add item'))
  expect(dialog().textContent).toContain('New item')
})

it('рулон: размер из ширины и толщины; у сырья линия рулонов по желанию', async () => {
  const site = await open({ api: { [POST]: () => json(product('10X0.10', { kind: 'roll' }), 201) } })
  const pick = async (label: string, value: string) => {
    site.page.findAllComponents({ name: 'VSelect' }).find((found) => found.props('label') === label)!.vm.$emit('update:modelValue', value)
    await flushPromises()
  }
  const lines = () => site.page.findAllComponents({ name: 'VSelect' }).find((found) => found.props('label') === 'Processing line')
  await click(button('Add'))
  await pick('Section', 'raw')
  expect([lines()!.props('modelValue'), lines()!.props('items').map((option: { title: string }) => option.title)]).toEqual(['none', ['Roll PP production', 'Not for Roll PP']])
  await pick('Section', 'roll')
  expect([lines(), dialog().textContent!.includes('Width X thickness')]).toEqual([undefined, true])
  await fill('Size', '10x0,1')
  expect(dialog().textContent).toContain('10X0.10, code R10')
  document.querySelector<HTMLFormElement>('#product-form')!.requestSubmit()
  await flushPromises()
  expect(sent(site)[0]!.body).toEqual({ kind: 'roll', name: '10X0.10' })
})
