import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createUi } from './vuetify.ts'

it('панель браузера на телефоне того же цвета, что и сайт', () => {
  const page = new DOMParser().parseFromString(readFileSync('apps/web/index.html', 'utf8'), 'text/html')
  const colors = [...page.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.getAttribute('content'))
  expect(colors).toEqual([createUi('id').theme.themes.value.light!.colors.primary])
})
