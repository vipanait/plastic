<script setup lang="ts">
import { watch } from 'vue'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useKeyedLoad } from '../../shared/use-keyed-load.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { inPeriod } from './periods.ts'
import { type ReportTab, type ReportView, useReportView, viewQuery } from './report-view.ts'
import ReportOverview from './ReportOverview.vue'
import ReportTables from './ReportTables.vue'
import ReviewBlock from './ReviewBlock.vue'
import ReviewPage from './ReviewPage.vue'
import StockPage from './StockPage.vue'

/** Отчёт за период: общая загрузка и вкладки. Что именно открыто, записано в адресе страницы. */
const props = defineProps<{ from: string; to: string; /** Календарный месяц: он сравнивается с месяцем. */ month: boolean }>()
const { api } = useSession()
const { view, open } = useReportView()
const { data: report, error, loading, load, reload } = useLoad(() => api.reportTotals(props.from, props.to))
watch(() => [props.from, props.to], reload, { immediate: true })
// Пока отчёт открыт, работники вносят данные.
whenShown(load)

/** Сравнение загружается отдельно и только на обзоре: его ошибка не мешает отчёту. */
const comparison = useKeyedLoad(
  () => (view.value.view === 'overview' ? [props.from, props.to, props.month, view.value.compare].join() : null),
  async () => (view.value.compare ? api.reportComparison(props.from, props.to, view.value.compare, props.month ? 'month' : 'days') : null),
)
const { data: compared, error: compareError, loading: comparing } = comparison
/** Сводка проверок одна для блока на обзоре и для списка за ним. */
const { data: review, error: reviewError, loading: reviewing, load: loadReview } = useKeyedLoad(
  () => (view.value.view === 'overview' || view.value.view === 'review' ? [props.from, props.to].join() : null), () => api.reportReview(props.from, props.to),
)

/** Что раскрыто. Хранится снаружи: после отчёта за день всё остаётся раскрытым. */
const openedTables = defineModel<string[]>('openedTables', { required: true })
const shownTable = defineModel<string | null>('shownTable', { required: true })
const openedCharts = defineModel<string[]>('openedCharts', { required: true })

/** Каждая вкладка помнит, что на ней было открыто. Сравнение общее. */
const remembered = new Map<ReportTab, ReportView>()
watch(view, (now) => remembered.set(now.view, now), { immediate: true })
function openTab(tab: ReportTab) {
  if (tab === view.value.view) return
  const { month, ...rest } = remembered.get(tab) ?? { ...viewQuery({}), view: tab }
  void open({ ...rest, month: month && inPeriod(month, props) ? month : undefined, compare: view.value.compare })
}
</script>

<template>
  <div>
    <v-tabs :model-value="view.view === 'review' ? 'overview' : view.view" color="primary" class="mb-4" @update:model-value="openTab($event as ReportTab)">
      <v-tab value="overview" @click="openTab('overview')">{{ $t('report.overview') }}</v-tab>
      <v-tab value="tables">{{ $t('report.tables') }}</v-tab>
      <v-tab value="stock">{{ $t('report.stock') }}</v-tab>
    </v-tabs>
    <LoadError v-if="error && (view.view === 'overview' || view.view === 'tables')" :text="error" :busy="loading" @retry="load" />
    <!-- Не удалось обновить: прежние числа остаются под сообщением. -->
    <ReportTables v-if="view.view === 'tables'" v-model:opened="openedTables" v-model:shown="shownTable" :from="from" :to="to" :totals="report" />
    <ReviewPage v-else-if="view.view === 'review'" :from="from" :to="to" :review="review" :error="reviewError" :loading="reviewing" @retry="loadReview" />
    <StockPage v-else-if="view.view === 'stock'" :from="from" :date="to" />
    <ReportOverview v-else v-model:opened-charts="openedCharts" :from="from" :to="to" :report="report" :loading="loading" :comparison="compared" :comparing="comparing" :compare-error="compareError" @retry-comparison="comparison.load">
      <ReviewBlock :to="to" :review="review" :error="reviewError" :loading="reviewing" @retry="loadReview" />
    </ReportOverview>
    <LoadingState v-if="view.view === 'tables' && view.mode === 'total' && !report && !error" />
  </div>
</template>
