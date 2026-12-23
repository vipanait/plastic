import type { Member } from '@plastic/contracts'
import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { button, click, dewi, failure, json, openSite, text } from '../../../test/site.ts'

const person = (n: number, full_name: string, extra: Partial<Member> = {}): Member => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, email: `${full_name.split(' ')[0]!.toLowerCase()}@example.com`,
  full_name, role: 'worker', status: 'active', has_signed_in: true, version: 3, ...extra,
})
const self = person(1, dewi.full_name, { id: dewi.id, role: 'admin' })
const budi = person(2, 'Budi Santoso')
const joko = person(3, 'Joko Susilo', { status: 'blocked' })
const LIST = 'GET /v1/members'
const PATCH = `PATCH /v1/members/${budi.id}`

const open = (api: NonNullable<Parameters<typeof openSite>[0]['api']> = {}, width = 1280) =>
  openSite({ path: '/users', width, api: { [LIST]: () => json({ members: [budi, self, joko] }), ...api } })
type Site = Awaited<ReturnType<typeof open>>
const sent = (site: Site) => site.calls.filter((call) => call.method !== 'GET')

const row = (name: string) => [...document.querySelectorAll<HTMLElement>('main tbody tr, main .v-list-item')].find((item) => item.textContent?.includes(name))!
const dialog = () => {
  const open = [...document.querySelectorAll<HTMLElement>('.v-dialog')].filter((item) => getComputedStyle(item).display !== 'none')
  return open.at(-1) ?? null
}
const shownDialog = () => dialog()!
async function fill(label: string, value: string) {
  const input = [...shownDialog().querySelectorAll('input')].find(
    (item) => shownDialog().querySelector(`label[for="${item.id}"]`)?.textContent?.trim() === label,
  )!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
async function chooseRole(site: Site, name: string, role: string) {
  const select = site.page.findAllComponents({ name: 'VSelect' }).find((item) => row(name).contains(item.element))!
  select.vm.$emit('update:modelValue', role)
  await flushPromises()
}

it('список показывает имя, email, роль и статус', async () => {
  await open({ [LIST]: () => json({ members: [budi, self, joko, person(4, 'Rina Kusuma', { has_signed_in: false })] }) })
  for (const part of ['Budi Santoso', 'budi@example.com', 'Worker', 'Active']) expect(row('Budi').textContent).toContain(part)
  expect(row('Joko').textContent).toContain('Blocked')
  expect(row('Rina').textContent).toContain('Not signed in')
})

it.each([1280, 390])('в своей строке нет выбора роли и кнопок, есть «Это вы» (ширина %i)', async (width) => {
  await open({}, width)
  expect(row('Dewi').textContent).toContain('This is you')
  expect(row('Dewi').querySelectorAll('button, input')).toHaveLength(0)
  expect(row('Budi').querySelectorAll('button').length).toBeGreaterThan(0)
})

it('смена роли: отмена ничего не шлёт и оставляет прежнюю роль', async () => {
  const site = await open()
  await chooseRole(site, 'Budi', 'admin')
  expect(shownDialog().textContent).toContain('Change role?')
  expect(shownDialog().textContent).toContain('Gets full access')
  await click(button('Cancel', shownDialog()))
  expect(sent(site)).toEqual([])
  expect(row('Budi').textContent).toContain('Worker')
  expect(row('Budi').textContent).not.toContain('Administrator')
})

it('смена роли: подтверждение шлёт role и version', async () => {
  const site = await open({ [PATCH]: () => json({ ...budi, role: 'admin', version: 4 }) })
  await chooseRole(site, 'Budi', 'admin')
  await click(button('Change role', shownDialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, role: 'admin' }])
  expect(row('Budi').textContent).toContain('Administrator')
  expect(text()).toContain('Role changed')
})

it('блокировка требует подтверждения', async () => {
  const site = await open({ [PATCH]: () => json({ ...budi, status: 'blocked', version: 4 }) })
  await click(button('Block', row('Budi')))
  expect(shownDialog().textContent).toContain('Block Budi Santoso?')
  expect(sent(site)).toEqual([])
  await click(button('Block', shownDialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, status: 'blocked' }])
  expect(row('Budi').textContent).toContain('Blocked')
})

it('заблокированного можно разблокировать', async () => {
  const site = await open({ [`PATCH /v1/members/${joko.id}`]: () => json({ ...joko, status: 'active', version: 4 }) })
  await click(button('Unblock', row('Joko')))
  await click(button('Unblock', shownDialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, status: 'active' }])
})

it('VERSION_CONFLICT: показать текст и перечитать список', async () => {
  const site = await open({ [PATCH]: () => failure('VERSION_CONFLICT', 409) })
  site.handlers[LIST] = () => json({ members: [{ ...budi, full_name: 'Budi Hartono', version: 9 }, self] })
  await chooseRole(site, 'Budi', 'admin')
  await click(button('Change role', shownDialog()))
  expect(text()).toContain('Someone else has changed this record.')
  expect(row('Budi').textContent).toContain('Budi Hartono')
})

it('добавление: два быстрых нажатия — один запрос', async () => {
  let answer = (_: Response) => {}
  const site = await open({ 'POST /v1/members': () => new Promise<Response>((resolve) => { answer = resolve }) })
  await click(button('Add'))
  await fill('Name', ' Agus Pratama ')
  await fill('Google account email', ' agus@example.com ')
  const submit = button('Add', shownDialog())
  submit.click()
  submit.click()
  await flushPromises()
  await click(submit)
  expect(sent(site).map((call) => call.body)).toEqual([{ email: 'agus@example.com', full_name: 'Agus Pratama', role: 'worker' }])
  answer(json(person(5, 'Agus Pratama', { has_signed_in: false }), 201))
  await flushPromises()
  expect(text()).toContain('User added')
  expect(row('Agus')).toBeDefined()
})

it('добавление: неверные имя и email видны под полями, запроса нет', async () => {
  const site = await open()
  await click(button('Add'))
  await fill('Google account email', 'agus')
  await click(button('Add', shownDialog()))
  expect(shownDialog().textContent).toContain('Enter a name')
  expect(shownDialog().textContent).toContain('Enter an email, for example name@gmail.com')
  expect(sent(site)).toEqual([])
})

it('EMAIL_ALREADY_EXISTS показан под полем email, введённое не потеряно', async () => {
  await open({ 'POST /v1/members': () => failure('EMAIL_ALREADY_EXISTS', 409, ['email']) })
  await click(button('Add'))
  await fill('Name', 'Budi S.')
  await fill('Google account email', 'budi@example.com')
  await click(button('Add', shownDialog()))
  const field = [...shownDialog().querySelectorAll('.v-text-field')].find((item) => item.textContent?.includes('Google account email'))!
  expect(field.textContent).toContain('This email is already on the list')
  expect([...shownDialog().querySelectorAll<HTMLInputElement>('.v-text-field input')].map((item) => item.value)).toEqual(['Budi S.', 'budi@example.com'])
})

it('изменение шлёт только то, что поменялось', async () => {
  const site = await open({ [PATCH]: () => json({ ...budi, full_name: 'Budi S.', version: 4 }) })
  await click(button('Edit', row('Budi')))
  await fill('Name', 'Budi S.')
  await click(button('Save', shownDialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, full_name: 'Budi S.' }])
  expect(text()).toContain('Changes saved')
})

it('сохранение без изменений закрывает форму без запроса', async () => {
  const site = await open()
  await click(button('Edit', row('Budi')))
  await click(button('Save', shownDialog()))
  expect(sent(site)).toEqual([])
})

it('чужое изменение во время правки: форма показывает новые данные и не затирает их', async () => {
  const site = await open({ [PATCH]: () => failure('VERSION_CONFLICT', 409) })
  await click(button('Edit', row('Budi')))
  await fill('Name', 'Budi S.')
  site.handlers[LIST] = () => json({ members: [{ ...budi, role: 'admin', version: 9 }, self] })
  await click(button('Save', shownDialog()))
  expect(shownDialog().textContent).toContain('Someone else has changed this record.')
  site.handlers[PATCH] = () => json({ ...budi, full_name: 'Budi S.', role: 'admin', version: 10 })
  await fill('Name', 'Budi S.')
  await click(button('Save', shownDialog()))
  expect(sent(site).at(-1)?.body).toEqual({ version: 9, full_name: 'Budi S.' })
})

it('на телефоне блокировка есть в карточке человека', async () => {
  const site = await open({ [PATCH]: () => json({ ...budi, status: 'blocked', version: 4 }) }, 390)
  await click(button('Edit', row('Budi')))
  await click(button('Block', shownDialog()))
  await click(button('Block', shownDialog()))
  expect(sent(site).map((call) => call.body)).toEqual([{ version: 3, status: 'blocked' }])
})

it('список не загрузился: текст ошибки и кнопка повтора', async () => {
  const site = await open({ [LIST]: () => Promise.reject(new TypeError('Failed to fetch')) })
  expect(text()).toContain('Cannot reach the server.')
  site.handlers[LIST] = () => json({ members: [budi] })
  await click(button('Try again'))
  expect(row('Budi')).toBeDefined()
})

it('пустой поиск: «Никого не нашли» и сброс', async () => {
  const site = await open()
  await site.page.find('input[type="text"], input[type="search"]').setValue('andi')
  expect(text()).toContain('No one found')
  await click(button('Reset'))
  expect(row('Budi')).toBeDefined()
})

it('блокировка администратора во время работы: экран отказа без лишней ошибки', async () => {
  const site = await open({ [PATCH]: () => failure('ACCESS_NOT_ALLOWED', 403) })
  await click(button('Block', row('Budi')))
  await click(button('Block', shownDialog()))
  expect(site.path()).toBe('/denied')
  expect(text()).not.toContain('Server error')
})

it('выбрать можно только работника или администратора', async () => {
  const site = await open()
  const items = site.page.findAllComponents({ name: 'VSelect' }).map((select) => (select.props('items') as { value: string | null }[]).map((item) => item.value))
  expect(items.length).toBeGreaterThan(1)
  for (const values of items) expect(values.filter(Boolean)).toEqual(['worker', 'admin'])
})
