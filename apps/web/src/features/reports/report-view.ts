import { type ChangeReason, changeReasonSchema, type Comparison, comparisonSchema, type FlowMetric, flowMetricSchema, totalKeySchema } from '@plastic/contracts'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** review — список, который открывают с обзора. */
const views = ['overview', 'review', 'tables'] as const
export type ReportTab = (typeof views)[number]
const modes = ['total', 'days'] as const
export type TablesMode = (typeof modes)[number]
/** Таблицы итогов, на которые можно сослаться. */
const totalSections = ['lem', 'processing', ...totalKeySchema.options, 'size_codes'] as const
export type TotalSection = (typeof totalSections)[number]
const daySections = ['jenis', 'lem'] as const
const groups = ['finished', 'lem'] as const
const measures = ['in', 'out', 'closing'] as const
/** С чем можно сравнить период. */
export const compared = comparisonSchema.options
const codeFilters = ['nonzero', 'all', 'zero'] as const
export type CodeFilter = (typeof codeFilters)[number]

/** Что открыто в отчёте. Всё это записано в адресе страницы, поэтому работают ссылки, перезагрузка и «Назад». */
export interface ReportView {
  view: ReportTab
  mode: TablesMode
  /** Раскрытая таблица итогов, а в режиме по дням — часть: jenis или lem. */
  section?: TotalSection | 'jenis' | undefined
  /** Главное число, у которого открыта расшифровка по позициям. */
  detail?: FlowMetric | undefined
  /** Группа на графике и в расшифровке. */
  group: (typeof groups)[number]
  product?: string | undefined
  /** Месяц таблицы по дням, ГГГГ-ММ. */
  month?: string | undefined
  measure: (typeof measures)[number]
  /** На телефоне график месяца можно смотреть неделями. */
  step?: 'week' | undefined
  /** С чем сравнивать главные числа. Остаётся при смене периода. */
  compare?: Comparison | undefined
  /** Причина в списке необычных операций. */
  reason?: ChangeReason | undefined
  q: string
  top?: '10' | undefined
  codes: CodeFilter
}

const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/
const month = /^\d{4}-(0[1-9]|1[0-2])$/

export function viewQuery(query: Record<string, unknown>): ReportView {
  const one = <const T extends string>(name: string, allowed: readonly T[]) => allowed.find((value) => value === query[name])
  const like = (name: string, pattern: RegExp) => { const value = query[name]; return typeof value === 'string' && pattern.test(value) ? value : undefined }
  const mode = one('mode', modes) ?? 'total'
  return {
    view: one('view', views) ?? 'overview', mode, section: mode === 'days' ? one('section', daySections) : one('section', totalSections),
    detail: mode === 'days' ? undefined : one('detail', flowMetricSchema.options), group: one('group', groups) ?? 'finished', step: one('step', ['week']), compare: one('compare', compared), reason: one('reason', changeReasonSchema.options), product: like('product', uuid), month: like('month', month), measure: one('measure', measures) ?? 'in',
    q: like('q', /^.{1,80}$/) ?? '', top: one('top', ['10']), codes: one('codes', codeFilters) ?? 'nonzero',
  }
}

const defaults: Partial<Record<keyof ReportView, string>> = { view: 'overview', mode: 'total', group: 'finished', measure: 'in', codes: 'nonzero' }
/** Только то, что отличается от обычного вида: прежние адреса отчёта не меняются. */
export const viewParams = (view: ReportView): Record<string, string> =>
  Object.fromEntries(Object.entries(view).filter(([name, value]) => value && value !== defaults[name as keyof ReportView])) as Record<string, string>

/** Фильтр позиции виден в отчёте за день, в таблице по дням и в списке операций. В остальных местах его не заметили бы, поэтому он туда не переходит. */
export const forPeriod = (view: ReportView, oneDay: boolean): ReportView => (oneDay || view.mode === 'days' || view.view === 'review' ? view : { ...view, product: undefined })

const periodNames = ['period', 'date', 'from', 'to']

export function useReportView() {
  const route = useRoute()
  const router = useRouter()
  const view = computed(() => viewQuery(route.query))
  /** Адрес того же периода с другим видом. */
  const linkTo = (change: Partial<ReportView>) => ({
    path: '/reports',
    query: { ...Object.fromEntries(periodNames.flatMap((name) => (route.query[name] ? [[name, route.query[name]]] : []))), ...viewParams({ ...view.value, ...change }) },
  })
  /** Другой период с тем же видом: один день открывается отчётом за день. */
  const periodLink = ({ from, to }: { from: string; to: string }, change: Partial<ReportView> = {}) =>
    ({ path: '/reports', query: { ...(from === to ? { date: from } : { period: 'range', from, to }), ...viewParams(forPeriod({ ...view.value, ...change }, from === to)) } })
  return {
    view, linkTo, periodLink,
    open: (change: Partial<ReportView>) => router.push(linkTo(change)),
    /** Мелкие настройки вида не становятся отдельным шагом кнопки «Назад». */
    adjust: (change: Partial<ReportView>) => router.replace(linkTo(change)),
  }
}
