<script setup lang="ts">
import type { ComparisonReport, TotalsReport } from '@plastic/contracts'
import ComparisonBar from './ComparisonBar.vue'
import MainNumbers from './MainNumbers.vue'
import PeriodCharts from './PeriodCharts.vue'
import StockShortList from './StockShortList.vue'

defineProps<{ report: TotalsReport; comparison: ComparisonReport | null; comparing: boolean; compareError: string | null }>()
defineEmits<{ retryComparison: [] }>()
/** Раскрытые графики на телефоне. Хранятся снаружи: при смене месяца остаются раскрытыми. */
const openedCharts = defineModel<string[]>('openedCharts', { required: true })
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <ComparisonBar :from="report.from" :to="report.to" :comparison="comparison" :loading="comparing" :error="compareError" @retry="$emit('retryComparison')" />
    <MainNumbers :summary="report.charts.summary" :changes="comparison?.changes ?? null" />
    <PeriodCharts v-model:opened="openedCharts" :charts="report.charts" :from="report.from" :to="report.to" />
    <StockShortList :stock="report.charts.stock" :date="report.to" />
  </div>
</template>
