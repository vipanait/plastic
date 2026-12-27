<script setup lang="ts">
import type { TotalsReport } from '@plastic/contracts'
import CountsTable from './CountsTable.vue'
import ReportDaysTable from './ReportDaysTable.vue'
import { type TablesMode, useReportView } from './report-view.ts'
import TotalsTables from './TotalsTables.vue'

defineProps<{ from: string; to: string; /** Ещё не загружены или не загрузились. */ totals: TotalsReport | null }>()
/** Раскрытые таблицы. Хранятся снаружи: при смене месяца и вкладки остаются раскрытыми. */
const opened = defineModel<string[]>('opened', { required: true })
const { view, open } = useReportView()
/** Фильтры у режимов разные, поэтому не переносятся. */
const setMode = (mode: TablesMode) => open({ mode, section: undefined, product: undefined, q: '' })
</script>

<template>
  <div>
    <v-btn-toggle
      :model-value="view.mode" mandatory variant="outlined" color="primary" divided class="mb-4" :aria-label="$t('report.mode')" @update:model-value="setMode"
    >
      <v-btn value="total">{{ $t('report.totals') }}</v-btn>
      <v-btn value="days">{{ $t('report.byDays') }}</v-btn>
    </v-btn-toggle>
    <ReportDaysTable v-if="view.mode === 'days'" :from="from" :to="to" />
    <TotalsTables v-else-if="totals" v-model:opened="opened" :report="totals" />
    <CountsTable v-if="totals && totals.counts.length > 0" :report="totals" class="mt-4" />
  </div>
</template>
