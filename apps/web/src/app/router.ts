import type { Role } from '@plastic/contracts'
import { isWorkDate } from '@plastic/domain'
import { createRouter, type RouterHistory } from 'vue-router'
import CallbackPage from '../features/auth/CallbackPage.vue'
import DeniedPage from '../features/auth/DeniedPage.vue'
import LoginPage from '../features/auth/LoginPage.vue'
import type { Session } from '../features/auth/session.ts'
import DayPage from '../features/days/DayPage.vue'
import DaysPage from '../features/days/DaysPage.vue'
import PrivacyPage from '../features/privacy/PrivacyPage.vue'
import ProductsPage from '../features/products/ProductsPage.vue'
import DayReportPage from '../features/reports/DayReportPage.vue'
import MonthReportPage from '../features/reports/MonthReportPage.vue'
import { isMonth } from '../features/reports/months.ts'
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

export const createPages = (history: RouterHistory) =>
  createRouter({
    history,
    routes: [
      { path: '/login', component: LoginPage, meta: { public: true } },
      { path: '/denied', component: DeniedPage, meta: { public: true } },
      { path: '/auth/callback', component: CallbackPage, meta: { public: true } },
      // Адрес указан в настройках входа Google.
      { path: '/privacy', component: PrivacyPage, meta: { public: true } },
      // Сюда попадают после входа и с закрытых страниц: guardPages ведёт на главную роли.
      { path: '/', component: LoadingState },
      { path: '/days', component: DaysPage, meta: { title: 'nav.days' } },
      {
        path: '/reports/day', component: DayReportPage, meta: { roles: ['admin'], title: 'nav.dayReport' },
        props: ({ query }) => ({ date: typeof query.date === 'string' && isWorkDate(query.date) ? query.date : undefined }),
      },
      {
        path: '/reports/month', component: MonthReportPage, meta: { roles: ['admin'], title: 'nav.monthReport' },
        props: ({ query }) => ({ month: typeof query.month === 'string' && isMonth(query.month) ? query.month : undefined }),
      },
      {
        path: '/days/:date(\\d{4}-\\d{2}-\\d{2})', component: DayPage, meta: { title: 'nav.days' },
        props: ({ params, query }) => ({ date: params.date, fromReport: query.from === 'report' }),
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
    if (to.path === '/') return session.me.value.role === 'admin' ? '/reports/day' : '/days'
    return !to.meta.roles || to.meta.roles.includes(session.me.value.role) || '/'
  })
}
