<script setup lang="ts">
import { mdiArrowRight, mdiChartBar, mdiTable } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ChartCanvas from './ChartCanvas.vue'
import { type ChartView, isEmpty } from './charts.ts'

const props = defineProps<{ title: string; chart: ChartView }>()
const { n, t } = useI18n()
const failed = ref(false)
const asked = ref(false)
const table = computed(() => failed.value || asked.value)
const value = (item: number | null | undefined) => (item === null || item === undefined ? '' : n(item, { maximumFractionDigits: 2 }))
/** Отрезок, на который нажали. */
const picked = ref<number | null>(null)
const link = computed(() => (picked.value === null ? undefined : props.chart.links[picked.value]))
watch(() => props.chart, () => { picked.value = null })
</script>

<template>
  <div>
    <div class="d-flex align-center mb-2">
      <div class="flex-grow-1 d-flex flex-wrap ga-2"><slot /></div>
      <v-btn
        v-if="!failed && !isEmpty(chart.data)" :icon="asked ? mdiChartBar : mdiTable" variant="text"
        :aria-label="`${title}: ${t(asked ? 'charts.showChart' : 'charts.showTable')}`" @click="asked = !asked"
      />
    </div>
    <p v-if="isEmpty(chart.data)">{{ $t('report.nothing') }}</p>
    <template v-else>
      <v-table v-if="table" density="compact">
        <thead><tr><th>{{ chart.axis }}</th><th v-for="series in chart.data.series" :key="series.label" class="text-end">{{ series.label }}</th></tr></thead>
        <tbody>
          <tr v-for="(label, index) in chart.data.titles" :key="label">
            <td class="py-1"><RouterLink :to="chart.links[index]!.to" class="text-primary">{{ label }}</RouterLink></td>
            <td v-for="series in chart.data.series" :key="series.label" class="text-end">{{ value(series.values[index]) }}</td>
          </tr>
        </tbody>
      </v-table>
      <template v-else>
        <ChartCanvas :chart="chart" :label="title" @failed="failed = true" @pick="picked = $event" />
        <div class="d-flex align-center" style="min-height: 48px" aria-live="polite">
          <v-btn v-if="link" variant="tonal" color="primary" :to="link.to" :active="false" :append-icon="mdiArrowRight">{{ link.text }}</v-btn>
          <span v-else class="text-body-small text-medium-emphasis">{{ $t('charts.pickHint') }}</span>
        </div>
      </template>
      <p v-if="chart.data.partial" class="text-body-small text-medium-emphasis mt-2">{{ $t('charts.partial') }}</p>
    </template>
  </div>
</template>
