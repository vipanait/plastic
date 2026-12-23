import type { Locale, Me } from '@plastic/contracts'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { inject, type InjectionKey, ref } from 'vue'
import { type AccessLost, ApiError, createApi, isAccessLost } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'

interface TokenAnswer {
  data: { session: { access_token: string } | null }
  error: Error | null
}
/** Часть Supabase Auth, которая нужна сайту. */
export interface AuthClient {
  getSession(): Promise<TokenAnswer>
  refreshSession(): Promise<TokenAnswer>
  signInWithOAuth(request: {
    provider: 'google'
    options: { redirectTo: string; queryParams?: Record<string, string> }
  }): Promise<{ error: Error | null }>
  exchangeCodeForSession(code: string): Promise<{ error: Error | null }>
  signOut(options: { scope: 'local' }): Promise<unknown>
}

/** Почему человек уходит: сам или вход устарел. */
export type LeaveReason = 'signOut' | 'expired'

export type Session = ReturnType<typeof createSession>
export const sessionKey: InjectionKey<Session> = Symbol('session')
export const useSession = (): Session => inject(sessionKey)!

export function createSession(deps: {
  auth: AuthClient
  fetch?: typeof fetch
  navigate(path: '/login' | '/denied'): Promise<unknown>
  /** null — человек язык ещё не выбирал. */
  showLocale(saved: Locale | null): void
}) {
  const { auth } = deps
  const me = ref<Me | null>(null)
  /** Ключ текста, если не удалось узнать, кто вошёл. */
  const loadError = ref<string | null>(null)
  const signInFailed = ref(false)
  /** Страница с несохранёнными данными спрашивает здесь, можно ли уйти. */
  let mayLeave: ((reason: LeaveReason) => Promise<boolean>) | null = null

  async function token(request: Promise<TokenAnswer>): Promise<string | null> {
    const { data, error } = await request
    // Без сети токен не обновить, но это не повод требовать новый вход.
    if (error && isAuthRetryableFetchError(error)) throw new ApiError('NETWORK', 0)
    return data.session?.access_token ?? null
  }
  const getToken = () => token(auth.getSession())

  async function leave(path: '/login' | '/denied') {
    me.value = null
    // Выход с этого устройства. Клиент Supabase стирает сессию и без сети.
    await auth.signOut({ scope: 'local' })
    await deps.navigate(path)
  }

  const api = createApi({
    baseUrl: '/api',
    getToken,
    refresh: () => token(auth.refreshSession()),
    onAccessLost: async (code: AccessLost) => {
      if (code === 'ACCESS_NOT_ALLOWED') return leave('/denied')
      if (!mayLeave || (await mayLeave('expired'))) await leave('/login')
    },
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  })

  return {
    api,
    me,
    loadError,
    signInFailed,

    /** Узнаёт, кто вошёл. Если доступа нет, сам уводит на нужный экран. */
    async load(): Promise<void> {
      loadError.value = null
      try {
        me.value = await api.me()
        deps.showLocale(me.value.locale)
      } catch (error) {
        if (!(error instanceof ApiError && isAccessLost(error.code))) loadError.value = errorKey(error)
      }
    },

    hasToken: () => getToken().then(Boolean, () => false),

    async signIn(options: { otherAccount?: boolean } = {}): Promise<void> {
      signInFailed.value = false
      const { error } = await auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${location.origin}/auth/callback`,
          ...(options.otherAccount ? { queryParams: { prompt: 'select_account' } } : {}),
        },
      })
      signInFailed.value = error !== null
    },

    /** Разбирает возврат от Google и отвечает, куда идти дальше. */
    async finishSignIn(params: URLSearchParams): Promise<'/' | '/login' | '/denied'> {
      // Эту строку возвращает хук базы, когда email нет в списке.
      if ([...params.values()].some((value) => value.includes('ACCESS_NOT_ALLOWED'))) return '/denied'
      const code = params.get('code')
      if (code) {
        const { error } = await auth.exchangeCodeForSession(code).catch((error: Error) => ({ error }))
        if (!error) return '/'
      }
      signInFailed.value = true
      return '/login'
    },

    async signOut(): Promise<void> {
      if (!mayLeave || (await mayLeave('signOut'))) await leave('/login')
    },

    /** Возвращает отмену. */
    askBeforeLeave(ask: (reason: LeaveReason) => Promise<boolean>): () => void {
      mayLeave = ask
      return () => { if (mayLeave === ask) mayLeave = null }
    },

    /** До входа меняет только экран, после входа сохраняет выбор в профиле. */
    async changeLocale(locale: Locale): Promise<void> {
      deps.showLocale(locale)
      if (me.value) me.value = await api.setLocale(locale)
    },
  }
}
