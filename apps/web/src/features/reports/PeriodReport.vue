<script setup lang="ts">
import { watch } from 'vue'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { type ReportTab, type ReportView, useReportView, viewQuery } from './report-view.ts'
import ReportOverview from './ReportOverview.vue'
import ReportTables from './ReportTables.vue'

/** Отчёт за период: общая загрузка и вкладки. Что именно открыто, записано в адресе страницы. */
const props = defineProps<{ from: string; to: string }>()
const { api } = useSession()
const { view, open } = useReportView()
const { data: report, error, loading, load, reload } = useLoad(() => api.reportTotals(props.from, props.to))
watch(() => [props.from, props.to], reload, { immediate: true })
// Пока отчёт открыт, работники вносят данные.
whenShown(load)

/** Что раскрыто. Хранится снаружи: после отчёта за день всё остаётся раскрытым. */
const openedTables = defineModel<string[]>('openedTables', { required: true })
const openedCharts = defineModel<string[]>('openedCharts', { required: true })

/** Каждая вкладка помнит, что на ней было открыто. */
const remembered = new Map<ReportTab, ReportView>()
watch(view, (now) => remembered.set(now.view, now), { immediate: true })
const openTab = (tab: ReportTab) => { if (tab !== view.value.view) void open(remembered.get(tab) ?? { ...viewQuery({}), view: tab }) }
</script>

<template>
  <div>
    <v-tabs :model-value="view.view" color="primary" class="mb-4" @update:model-value="openTab($event as ReportTab)">
      <v-tab value="overview">{{ $t('report.overview') }}</v-tab>
      <v-tab value="tables">{{ $t('report.tables') }}</v-tab>
    </v-tabs>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <!-- Не удалось обновить: прежние числа остаются под сообщением. -->
    <ReportTables v-if="view.view === 'tables'" v-model:opened="openedTables" :from="from" :to="to" :totals="report" />
    <ReportOverview v-else-if="report" v-model:opened-charts="openedCharts" :report="report" />
    <LoadingState v-if="!report && !error && !(view.view === 'tables' && view.mode === 'days')" />
  </div>
</template>
