<script setup lang="ts">
import type { TotalsReport } from '@plastic/contracts'
import CountsTable from './CountsTable.vue'
import ReportDetails from './ReportDetails.vue'
import ReportDaysTable from './ReportDaysTable.vue'
import { type TablesMode, useReportView } from './report-view.ts'
import TotalsTables from './TotalsTables.vue'

defineProps<{ from: string; to: string; /** Ещё не загружены или не загрузились. */ totals: TotalsReport | null }>()
/** Раскрытые таблицы. Хранятся снаружи: при смене месяца и вкладки остаются раскрытыми. */
const opened = defineModel<string[]>('opened', { required: true })
const shown = defineModel<string | null>('shown', { required: true })
const { view, open, adjust } = useReportView()
/** Фильтры у режимов разные, поэтому не переносятся. */
const setMode = (mode: TablesMode) => open({ mode, section: undefined, detail: undefined, product: undefined, q: '' })
</script>

<template>
  <div>
    <v-btn-toggle
      :model-value="view.mode" mandatory variant="outlined" color="primary" divided class="mb-4" :aria-label="$t('report.mode')" @update:model-value="setMode"
    >
      <v-btn value="total">{{ $t('report.totals') }}</v-btn>
      <v-btn value="days">{{ $t('report.byDays') }}</v-btn>
    </v-btn-toggle>
    <template v-if="view.detail">
      <div class="mb-4"><v-chip closable color="primary" variant="tonal" :close-label="$t('report.closeFilter')" @click:close="adjust({ detail: undefined, group: 'finished' })">
        {{ $t('report.openedFrom', { name: `${$t(`charts.${view.detail}`)}, ${view.group === 'lem' ? 'Mesin Lem' : $t('kind.finished')}` }) }}
      </v-chip></div>
      <ReportDetails :from="from" :to="to" :metric="view.detail" :group="view.group" class="mb-4" />
    </template>
    <ReportDaysTable v-if="view.mode === 'days'" :from="from" :to="to" />
    <TotalsTables v-else-if="totals" v-model:opened="opened" v-model:shown="shown" :report="totals" />
    <CountsTable v-if="totals && totals.counts.length > 0" :report="totals" class="mt-4" />
  </div>
</template>
