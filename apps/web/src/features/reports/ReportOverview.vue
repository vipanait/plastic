<script setup lang="ts">
import type { TotalsReport } from '@plastic/contracts'
import MainNumbers from './MainNumbers.vue'
import PeriodCharts from './PeriodCharts.vue'
import StockShortList from './StockShortList.vue'

defineProps<{ report: TotalsReport }>()
/** Раскрытые графики на телефоне. Хранятся снаружи: при смене месяца остаются раскрытыми. */
const openedCharts = defineModel<string[]>('openedCharts', { required: true })
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <MainNumbers :summary="report.charts.summary" />
    <PeriodCharts v-model:opened="openedCharts" :charts="report.charts" :from="report.from" :to="report.to" />
    <StockShortList :stock="report.charts.stock" :date="report.to" />
  </div>
</template>
