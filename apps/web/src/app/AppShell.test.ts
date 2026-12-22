import { expect, it } from 'vitest'
import { budi, button, click, dewi, json, openSite, text } from '../../test/site.ts'

const as = (me: object) => ({ 'GET /v1/me': () => json(me), 'GET /v1/members': () => json({ members: [] }) })
const menu = () => document.querySelector('nav')
const menuItems = () => [...(menu()?.querySelectorAll('a') ?? [])].map((link) => link.textContent?.trim())
const hidden = (element: Element | null) => element === null || element.closest('[inert]') !== null

it('у администратора в меню ровно «Beranda» и «Pengguna»', async () => {
  await openSite({ api: as({ ...dewi, locale: 'id' }) })
  expect(menuItems()).toEqual(['Beranda', 'Pengguna'])
  expect(hidden(menu())).toBe(false)
  expect(text()).toContain('TSA')
  expect(text()).not.toContain('Catatan Produksi')
})

it.each([
  ['worker', 1280], ['manager', 1280], ['worker', 390], ['manager', 390],
])('у %s на ширине %i навигации нет, но есть язык и выход', async (role, width) => {
  const site = await openSite({ width, api: as({ ...budi, role }) })
  expect(menu()).toBeNull()
  expect(text()).toContain('TSA')
  expect(button('ID').getAttribute('aria-pressed')).toBe('false')
  await click(button('Sign out'))
  expect(site.auth.signOut).toHaveBeenCalledTimes(1)
  expect(site.path()).toBe('/login')
})

it('на телефоне меню открывается кнопкой и закрывается после перехода', async () => {
  const site = await openSite({ width: 390, api: as(dewi) })
  expect(hidden(menu())).toBe(true)
  await click(button('Menu'))
  expect(hidden(menu())).toBe(false)
  await click(button('Users'))
  expect(site.path()).toBe('/users')
  expect(hidden(menu())).toBe(true)
})

it('на телефоне меню закрывается крестиком и при выборе уже открытой страницы', async () => {
  await openSite({ width: 390, api: as(dewi) })
  await click(button('Menu'))
  await click(button('Close menu'))
  expect(hidden(menu())).toBe(true)
  await click(button('Menu'))
  await click(button('Home'))
  expect(hidden(menu())).toBe(true)
})

it('текущая страница отмечена в меню', async () => {
  await openSite({ path: '/users', api: as(dewi) })
  expect(button('Users').getAttribute('aria-current')).toBe('page')
  expect(button('Home').getAttribute('aria-current')).toBeNull()
})
