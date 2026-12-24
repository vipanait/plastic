<script setup lang="ts">
import { mdiChartBar, mdiTable } from '@mdi/js'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ChartCanvas from './ChartCanvas.vue'
import { type ChartView, isEmpty } from './charts.ts'

defineProps<{ title: string; chart: ChartView }>()
const { n, t } = useI18n()
const failed = ref(false)
const asked = ref(false)
const table = computed(() => failed.value || asked.value)
const value = (item: number | null | undefined) => (item === null || item === undefined ? '' : n(item, { maximumFractionDigits: 2 }))
</script>

<template>
  <div>
    <div class="d-flex align-center mb-2">
      <div class="flex-grow-1"><slot /><p v-if="chart.hint" class="text-body-medium text-medium-emphasis">{{ chart.hint }}</p></div>
      <v-btn
        v-if="!failed && !isEmpty(chart.data)" :icon="asked ? mdiChartBar : mdiTable" variant="text"
        :aria-label="`${title}: ${t(asked ? 'charts.showChart' : 'charts.showTable')}`" @click="asked = !asked"
      />
    </div>
    <p v-if="isEmpty(chart.data)">{{ $t('report.nothing') }}</p>
    <v-table v-else-if="table" density="compact">
      <thead><tr><th>{{ chart.axis }}</th><th v-for="series in chart.data.series" :key="series.label" class="text-end">{{ series.label }}</th></tr></thead>
      <tbody>
        <tr v-for="(label, index) in chart.data.labels" :key="label">
          <td>{{ label }}</td><td v-for="series in chart.data.series" :key="series.label" class="text-end">{{ value(series.values[index]) }}</td>
        </tr>
      </tbody>
    </v-table>
    <ChartCanvas v-else :chart="chart" :label="title" @failed="failed = true" />
  </div>
</template>
