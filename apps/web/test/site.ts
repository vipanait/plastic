import type { Me } from '@plastic/contracts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '../src/app/App.vue'
import { createSite } from '../src/app/site.ts'
import { totals } from './reports.ts'

export const dewi: Me = {
  id: '11111111-1111-4111-8111-111111111111', email: 'dewi@example.com', full_name: 'Dewi Lestari', role: 'admin', locale: 'en',
}
export const budi: Me = {
  id: '22222222-2222-4222-8222-222222222222', email: 'budi@example.com', full_name: 'Budi Santoso', role: 'worker', locale: 'en',
}

export const json = (body: unknown, status = 200) => Response.json(body, { status })
export const failure = (code: string, status: number, fields?: string[]) => json({ error: { code, fields } }, status)

export interface Call { method: string; path: string; token: string | null; body: unknown }
type Handler = (call: Call) => Response | Promise<Response>

/** Настоящий сайт. Подменены только внешние стороны: Supabase Auth и сеть. */
export async function openSite(options: {
  path?: string
  token?: string | null
  /** Человек ещё не выбирал язык. Иначе до входа уже включён английский: на нём написаны тесты. */
  firstVisit?: boolean
  width?: number
  /** Настоящие переходы Vue: диалог сообщает, что открылся. */
  transitions?: boolean
  /** Ответы API по ключу «GET /v1/me». */
  api?: Record<string, Handler>
}) {
  window.history.replaceState(null, '')
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: options.width ?? 1280 })
  const calls: Call[] = []
  let token = options.token === undefined ? 'old' : options.token
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: token ? { access_token: token } : null }, error: null as Error | null })),
    refreshSession: vi.fn(async () => {
      if (token) token = 'new'
      return { data: { session: token ? { access_token: token } : null }, error: null as Error | null }
    }),
    signInWithOAuth: vi.fn(async (_: unknown) => ({ error: null as Error | null })),
    exchangeCodeForSession: vi.fn(async (_: string) => {
      token = 'old'
      return { error: null as Error | null }
    }),
    signOut: vi.fn(async (_: { scope: 'local' }) => {
      token = null
      return { error: null }
    }),
  }
  const handlers: Record<string, Handler> = {
    'GET /v1/me': () => json(dewi),
    'GET /v1/days': () => json({ today: '2026-03-10', first_open: null, days: [] }),
    'GET /v1/reports/day?date=2026-03-10': () => json({ date: '2026-03-10', today: '2026-03-10', updated_at: null, updated_by: null, products: [], processing: [] }),
    'GET /v1/reports/totals?from=2026-03-01&to=2026-03-10': () => json(totals()),
    ...options.api,
  }
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers)
    const call: Call = {
      method: init.method ?? 'GET',
      path: String(input).replace(/^\/api/, ''),
      token: headers.get('authorization')?.replace('Bearer ', '') ?? null,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    }
    calls.push(call)
    const quiet = call.path.startsWith('/v1/reports/review?') ? () => json({ from: '', to: '', low: 0, days: [], changes: 0 }) : undefined
    const handler = handlers[`${call.method} ${call.path}`] ?? quiet
    if (!handler) throw new Error(`Нет ответа для ${call.method} ${call.path}`)
    return handler(call)
  })
  const history = createMemoryHistory()
  history.replace(options.path ?? '/')
  const site = createSite({ auth, fetch, history })
  if (!options.firstVisit) await site.session.changeLocale('en')
  const page = mount(App, { global: { plugins: site.plugins, stubs: { transition: !options.transitions } }, attachTo: document.body })
  opened.push(page)
  await flushPromises()
  return { ...site, page, auth, calls, handlers, path: () => site.router.currentRoute.value.fullPath }
}

const opened: VueWrapper[] = []
afterEach(() => {
  for (const page of opened.splice(0)) page.unmount()
  document.body.innerHTML = ''
})

/** Весь видимый текст, включая диалоги: Vuetify рисует их рядом с приложением. */
export const text = () => document.body.textContent ?? ''

export function button(name: string, root: ParentNode = document): HTMLButtonElement {
  const found = [...root.querySelectorAll<HTMLButtonElement>('button, [role="button"], a[href]')].filter(
    (element) => (element.getAttribute('aria-label') ?? element.textContent ?? '').trim() === name,
  )
  if (found.length !== 1) throw new Error(`Кнопок «${name}»: ${found.length}`)
  return found[0]!
}
export async function click(element: HTMLElement) {
  element.click()
  await flushPromises()
}

/** Клавиша на элементе с фокусом. */
export async function press(element: HTMLElement, key: string) {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await flushPromises()
}
/** Сколько записей нашлось в справочнике. */
export const found = () => document.querySelector('main [role="status"]')?.textContent?.trim()
