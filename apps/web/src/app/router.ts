import type { Role } from '@plastic/contracts'
import { dayStages, isWorkDate } from '@plastic/domain'
import { createRouter, type RouterHistory } from 'vue-router'
import CallbackPage from '../features/auth/CallbackPage.vue'
import DeniedPage from '../features/auth/DeniedPage.vue'
import LoginPage from '../features/auth/LoginPage.vue'
import type { Session } from '../features/auth/session.ts'
import DayPage from '../features/days/DayPage.vue'
import DaysPage from '../features/days/DaysPage.vue'
import DayStagesPage from '../features/days/DayStagesPage.vue'
import PrivacyPage from '../features/privacy/PrivacyPage.vue'
import ProductsPage from '../features/products/ProductsPage.vue'
import { periodQuery } from '../features/reports/periods.ts'
import { viewParams, viewQuery } from '../features/reports/report-view.ts'
import ReportPage from '../features/reports/ReportPage.vue'
import UsersPage from '../features/users/UsersPage.vue'
import LoadingState from '../shared/LoadingState.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Страница открыта без входа. */
    public?: boolean
    /** Кому открыта страница. Не указано — всем, кто вошёл. */
    roles?: readonly Role[]
    /** Ключ заголовка для верхней панели телефона. Без него там стоит TSA. */
    title?: string
  }
}

/** Прокрутка после возврата: ждём, пока страница снова загрузится и станет не короче прежней. Человек уже листает сам — не мешаем. */
async function heightFor(top: number): Promise<boolean> {
  const moved = new AbortController()
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) window.addEventListener(type, () => moved.abort(), { capture: true, passive: true, signal: moved.signal })
  const deadline = Date.now() + 3000
  const fits = () => document.documentElement.scrollHeight >= top + window.innerHeight
  while (!fits() && Date.now() < deadline && !moved.signal.aborted) await new Promise((resolve) => setTimeout(resolve, 50))
  const ready = fits() && !moved.signal.aborted
  moved.abort()
  return ready
}
/** Часть страницы из ссылки появляется после загрузки. */
async function elementFor(hash: string): Promise<void> {
  const deadline = Date.now() + 3000
  while (!document.getElementById(hash.slice(1)) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50))
}
/** Настройки, которые открывают другой экран отчёта. Поиск и фильтры страницу не двигают. */
const screens = ['period', 'date', 'from', 'to', 'view', 'mode', 'detail', 'product']

export const createPages = (history: RouterHistory) =>
  createRouter({
    history,
    async scrollBehavior(to, from, saved) {
      if (saved) return (await heightFor(saved.top)) && saved
      if (to.hash) {
        await elementFor(to.hash)
        return { el: to.hash }
      }
      // К таблице из ссылки прокручивает сама страница.
      if (to.query.section && to.query.mode !== 'days' && to.query.section !== from.query.section) return false
      // В списке операций позиция — это фильтр, а не другой экран.
      const isFilter = (name: string) => name === 'product' && to.query.view === 'review' && from.query.view === 'review'
      return to.path !== from.path || screens.some((name) => to.query[name] !== from.query[name] && !isFilter(name)) ? { top: 0 } : false
    },
    routes: [
      { path: '/login', component: LoginPage, meta: { public: true } },
      { path: '/denied', component: DeniedPage, meta: { public: true } },
      { path: '/auth/callback', component: CallbackPage, meta: { public: true } },
      // Адрес указан в настройках входа Google.
      { path: '/privacy', component: PrivacyPage, meta: { public: true } },
      // Сюда попадают после входа и с закрытых страниц: guardPages ведёт на главную роли.
      { path: '/', component: LoadingState },
      { path: '/days', component: DaysPage, meta: { title: 'nav.days' } },
      { path: '/reports', component: ReportPage, meta: { roles: ['admin'], title: 'nav.report' }, props: ({ query }) => ({ query: periodQuery(query) }) },
      {
        path: '/days/:date(\\d{4}-\\d{2}-\\d{2})', component: DayStagesPage, meta: { title: 'nav.days' },
        props: ({ params, query }) => ({
          date: params.date,
          // В отчёт возвращаемся с теми же вкладкой и фильтром.
          back: query.from === 'report' ? { path: '/reports', query: { date: params.date, ...viewParams(viewQuery(query)) } } : '/days',
        }),
        beforeEnter: (to) => isWorkDate(String(to.params.date)) || '/days',
      },
      {
        // all — одна форма на все этапы.
        path: `/days/:date(\\d{4}-\\d{2}-\\d{2})/:stage(${dayStages.join('|')}|all)`, component: DayPage, meta: { title: 'nav.days' },
        props: ({ params, query }) => ({
          date: params.date, stage: params.stage === 'all' ? null : params.stage, back: { path: `/days/${String(params.date)}`, query },
        }),
        beforeEnter: (to) => isWorkDate(String(to.params.date)) || '/days',
      },
      { path: '/users', component: UsersPage, meta: { roles: ['admin'], title: 'nav.users' } },
      { path: '/products', component: ProductsPage, meta: { roles: ['admin'], title: 'nav.products' } },
      { path: '/:rest(.*)', redirect: '/' },
    ],
  })

/** Это удобство, а не защита: права проверяет API. */
export function guardPages(router: ReturnType<typeof createPages>, session: Session) {
  router.beforeEach(async (to) => {
    if (to.path === '/login' && (await session.hasToken())) return '/'
    if (to.meta.public) {
      session.loadError.value = null
      return true
    }
    if (!session.me.value) await session.load()
    if (session.loadError.value) return true // App покажет ошибку и кнопку повтора вместо страницы.
    if (!session.me.value) return false // Сессия уже увела на вход или отказ.
    if (to.path === '/') return session.me.value.role === 'admin' ? '/reports' : '/days'
    return !to.meta.roles || to.meta.roles.includes(session.me.value.role) || '/'
  })
}
