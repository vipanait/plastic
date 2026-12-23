import { expect, it } from 'vitest'
import { budi, button, click, dewi, json, openSite, text } from '../../test/site.ts'

const as = (me: object) => ({ 'GET /v1/me': () => json(me), 'GET /v1/members': () => json({ members: [] }), 'GET /v1/products': () => json({ products: [] }) })
const menu = () => document.querySelector('nav')
const menuItems = () => [...(menu()?.querySelectorAll('a') ?? [])].map((link) => link.textContent?.trim())
const hidden = (element: Element | null) => element === null || element.closest('[inert]') !== null

it.each([
  ['admin', ['Beranda', 'Barang', 'Pengguna']],
  ['manager', ['Beranda', 'Barang']],
])('меню для %s: %o', async (role, expected) => {
  await openSite({ api: as({ ...dewi, role, locale: 'id' }) })
  expect(menuItems()).toEqual(expected)
  expect(hidden(menu())).toBe(false)
  expect(text()).toContain('TSA')
  expect(text()).not.toContain('Catatan Produksi')
})

it.each([1280, 390])('у работника на ширине %i навигации нет, но есть язык и выход', async (width) => {
  const site = await openSite({ width, api: as(budi) })
  expect(menu()).toBeNull()
  expect(text()).toContain('TSA')
  expect(button('ID').getAttribute('aria-pressed')).toBe('false')
  await click(button('Sign out'))
  expect(site.auth.signOut).toHaveBeenCalledTimes(1)
  expect(site.path()).toBe('/login')
})

it.each([['worker', '/products', '/'], ['worker', '/users', '/'], ['manager', '/users', '/'], ['manager', '/products', '/products']])(
  '%s открывает %s и попадает на %s',
  async (role, path, expected) => {
    expect((await openSite({ path, api: as({ ...budi, role }) })).path()).toBe(expected)
  },
)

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
