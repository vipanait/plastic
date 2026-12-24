<script setup lang="ts">
import type { Chart as ChartType, ChartOptions } from 'chart.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { type ChartView, wrapLabel } from './charts.ts'

const props = defineProps<{ chart: ChartView; label: string }>()
/** График не нарисовать: не загрузилась библиотека или браузер без canvas. */
const emit = defineEmits<{ failed: [] }>()
const { n } = useI18n()
const { current } = useTheme()
const canvas = ref<HTMLCanvasElement | null>(null)
let drawn: ChartType | null = null
let library: typeof ChartType | null = null

const captions = computed(() => props.chart.data.captions ?? props.chart.data.labels)
const wrapped = computed(() => captions.value.map(wrapLabel))
const row = computed(() => Math.max(...wrapped.value.map((lines) => lines.length)) * 15 + 10)
const height = computed(() => (props.chart.horizontal ? wrapped.value.length * row.value + 30 : 260))
const number = (value: number) => n(value, { maximumFractionDigits: 2 })

function options(): ChartOptions {
  const text = String(current.value.colors['on-surface'])
  const grid = { color: '#E0E0E0' }
  const values = { beginAtZero: true, grid, border: { display: false }, ticks: { color: text, maxTicksLimit: 6, callback: (value: string | number) => number(Number(value)) }, ...(props.chart.max ? { max: props.chart.max } : {}) }
  const names = { grid: { display: false }, ticks: { color: text, maxRotation: 45, autoSkip: !props.chart.horizontal } }
  return {
    responsive: true, maintainAspectRatio: false, animation: false, indexAxis: props.chart.horizontal ? 'y' : 'x',
    // Подсказка появляется при нажатии на любое место столбца, а не только на сам столбец.
    interaction: { mode: 'index', intersect: false, axis: props.chart.horizontal ? 'y' : 'x' },
    scales: props.chart.horizontal ? { x: values, y: names } : { x: names, y: values },
    plugins: {
      legend: { display: props.chart.data.series.length > 1, position: 'bottom', labels: { color: text, boxWidth: 12, boxHeight: 12 } },
      tooltip: { callbacks: { title: ([item]) => (item ? props.chart.data.labels[item.dataIndex]! : ''), label: ({ dataset, dataIndex }) => `${dataset.label}: ${number(Number(dataset.data[dataIndex]))} ${props.chart.unit}` } },
    },
  }
}

function draw() {
  drawn?.destroy()
  drawn = null
  if (!library || !canvas.value) return
  drawn = new library(canvas.value, {
    type: props.chart.kind,
    data: {
      // Chart.js понимает подпись из нескольких строк, но в его типах её нет.
      labels: (props.chart.horizontal ? wrapped.value : captions.value) as string[],
      datasets: props.chart.data.series.map(({ label, color, values }) => ({
        label, data: values, backgroundColor: color, borderColor: color,
        ...(props.chart.kind === 'line' ? { borderWidth: 2, pointRadius: 4, pointHoverRadius: 6 } : { borderRadius: 4, maxBarThickness: 24, categoryPercentage: 0.8, barPercentage: 0.9 }),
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
  <div class="position-relative" :style="{ height: `${height}px` }"><canvas ref="canvas" role="img" :aria-label="label" /></div>
</template>
