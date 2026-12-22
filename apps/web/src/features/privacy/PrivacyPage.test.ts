import { expect, it } from 'vitest'
import { button, click, openSite, text } from '../../../test/site.ts'

it('политика открывается без входа и не обращается к API', async () => {
  const site = await openSite({ path: '/privacy', token: null })
  expect(site.path()).toBe('/privacy')
  expect(site.calls).toEqual([])
  expect(text()).toContain('Privacy policy')
})

// Решение заказчика: открытая страница не называет ни компанию, ни сервисы, на которых работает сайт.
const hidden = /TSA|Tiga Saudara|factory|pabrik|Vercel|Supabase/i

it('политика есть на обоих языках и не называет компанию и сервисы', async () => {
  await openSite({ path: '/privacy', token: null })
  expect(text()).not.toMatch(hidden)
  await click(button('ID'))
  expect(text()).not.toMatch(hidden)
  expect(text()).toContain('Kebijakan privasi')
  expect(text()).not.toContain('Privacy policy')
})

it('со страницы входа на политику ведёт ссылка, оттуда можно вернуться', async () => {
  const site = await openSite({ path: '/login', token: null })
  const link = site.page.find('a[href="/privacy"]')
  expect(link.text()).toBe('Privacy policy')
  await click(link.element as HTMLElement)
  expect(site.path()).toBe('/privacy')
  await click(site.page.find('a[href="/"]').element as HTMLElement)
  expect(site.path()).toBe('/login')
})
