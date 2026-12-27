import type { Locale } from '@plastic/contracts'
import type { Plugin } from 'vue'
import type { RouterHistory } from 'vue-router'
import { type AuthClient, createSession, sessionKey } from '../features/auth/session.ts'
import { createNotice, noticeKey } from '../shared/notice.ts'
import { createTexts } from './i18n.ts'
import { createPages, guardPages } from './router.ts'
import { createUi } from './vuetify.ts'

/** Собирает сайт. Внешние стороны передаются снаружи, чтобы тесты подменяли только их. */
export function createSite(deps: {
  auth: AuthClient
  fetch?: typeof fetch
  history: RouterHistory
}) {
  const i18n = createTexts('id')
  const ui = createUi('id')
  /** Пока человек не выбрал язык, сайт на индонезийском, каким бы ни был браузер. */
  const showLocale = (saved: Locale | null) => {
    const locale = saved ?? 'id'
    i18n.global.locale.value = locale
    ui.locale.current.value = locale
    document.documentElement.lang = locale
  }
  showLocale(null)

  const router = createPages(deps.history)
  const session = createSession({
    auth: deps.auth,
    navigate: (path) => router.replace(path),
    showLocale,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  })
  guardPages(router, session)

  const state: Plugin = {
    install(app) {
      app.provide(sessionKey, session)
      app.provide(noticeKey, createNotice())
    },
  }
  return { router, session, plugins: [i18n, ui, state, router] }
}
