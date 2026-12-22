import { expect, it } from 'vitest'
import { budi, json, openSite } from '../../../test/site.ts'

it('главная обращается по имени и говорит, что система в разработке', async () => {
  await openSite({ api: { 'GET /v1/me': () => json(budi) } })
  expect(document.querySelector('h1')?.textContent).toBe('Budi, the system is in development')
  expect(document.body.textContent).toContain('Forms and reports will appear here soon.')
  expect(document.querySelector('svg[aria-label]')?.getAttribute('aria-label')).toBe('Conveyor with bales of recycled plastic')
})
