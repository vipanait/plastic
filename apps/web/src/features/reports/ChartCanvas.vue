<script setup lang="ts">
import type { Chart as ChartType, ChartOptions } from 'chart.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import type { ChartView } from './charts.ts'

const props = defineProps<{ chart: ChartView; label: string }>()
/** График не нарисовать: не загрузилась библиотека или браузер без canvas. */
const emit = defineEmits<{ failed: []; pick: [index: number] }>()
const { n } = useI18n()
const { current } = useTheme()
const canvas = ref<HTMLCanvasElement | null>(null)
let drawn: ChartType | null = null
let library: typeof ChartType | null = null

/** Столько точек уже сливаются, поэтому они мельче. */
const MANY = 14
const number = (value: number) => n(value, { maximumFractionDigits: 2 })

function options(): ChartOptions {
  const text = String(current.value.colors['on-surface'])
  const grid = { color: '#E0E0E0' }
  const values = { beginAtZero: true, grid, border: { display: false }, ticks: { color: text, maxTicksLimit: 6, callback: (value: string | number) => number(Number(value)) } }
  // Подписи прореживаются, если не помещаются. Все значения остаются на графике, в подсказке и в таблице.
  const names = { grid: { display: false }, ticks: { color: text, maxRotation: 0, autoSkipPadding: 12 } }
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    // Подсказка появляется при нажатии на любое место столбца, а не только на сам столбец.
    interaction: { mode: 'index', intersect: false, axis: 'x' },
    scales: { x: names, y: values },
    onClick: (_, [item]) => { if (item) emit('pick', item.index) },
    plugins: {
      legend: { display: props.chart.data.series.length > 1, position: 'bottom', labels: { color: text, boxWidth: 12, boxHeight: 12 } },
      tooltip: { callbacks: { title: ([item]) => (item ? props.chart.data.titles[item.dataIndex]! : ''), label: ({ dataset, dataIndex }) => `${dataset.label}: ${number(Number(dataset.data[dataIndex]))} ${props.chart.unit}` } },
    },
  }
}

/** Любая ошибка рисования — повод показать таблицу. */
function draw() {
  try {
    redraw()
  } catch {
    emit('failed')
  }
}
function redraw() {
  drawn?.destroy()
  drawn = null
  if (!library || !canvas.value) return
  drawn = new library(canvas.value, {
    type: props.chart.kind,
    data: {
      labels: props.chart.data.labels,
      datasets: props.chart.data.series.map(({ label, color, values }) => ({
        label, data: values, backgroundColor: color, borderColor: color,
        ...(props.chart.kind === 'line' ? { borderWidth: 2, pointRadius: values.length > MANY ? 2.5 : 4, pointHoverRadius: 6 } : { borderRadius: 4, maxBarThickness: 24, categoryPercentage: 0.8, barPercentage: 0.9 }),
      })),
    },
    options: options(),
  })
}

onMounted(async () => {
  try {
    if (!canvas.value!.getContext('2d')) throw new Error('canvas')
    library = (await import('./chart-js.ts')).Chart
    draw()
  } catch {
    emit('failed')
  }
})
watch(() => props.chart, draw)
onBeforeUnmount(() => drawn?.destroy())
</script>

<template>
  <div class="position-relative" style="height: 260px"><canvas ref="canvas" role="img" class="cursor-pointer" :aria-label="label" /></div>
</template>
