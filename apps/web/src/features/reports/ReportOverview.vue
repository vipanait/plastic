<script setup lang="ts">
import type { ComparisonReport, TotalsReport } from '@plastic/contracts'
import ComparisonBar from './ComparisonBar.vue'
import LoadingState from '../../shared/LoadingState.vue'
import MainNumbers from './MainNumbers.vue'
import PeriodCharts from './PeriodCharts.vue'
import ReviewBlock from './ReviewBlock.vue'
import StockShortList from './StockShortList.vue'

defineProps<{ from: string; to: string; /** Ещё не загружен или не загрузился. */ report: TotalsReport | null; loading: boolean; comparison: ComparisonReport | null; comparing: boolean; compareError: string | null }>()
defineEmits<{ retryComparison: [] }>()
/** Раскрытые графики на телефоне. Хранятся снаружи: при смене месяца остаются раскрытыми. */
const openedCharts = defineModel<string[]>('openedCharts', { required: true })
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <ComparisonBar :from="from" :to="to" :comparison="comparison" :loading="comparing" :error="compareError" @retry="$emit('retryComparison')" />
    <MainNumbers v-if="report" :summary="report.charts.summary" :changes="comparison?.changes ?? null" />
    <LoadingState v-else-if="loading" />
    <ReviewBlock :from="from" :to="to" />
    <PeriodCharts v-if="report" v-model:opened="openedCharts" :charts="report.charts" :from="report.from" :to="report.to" />
    <StockShortList v-if="report" id="stock" style="scroll-margin-top: 80px" :stock="report.charts.stock" :date="report.to" />
  </div>
</template>
