<script setup lang="ts">
import type { Locale, ReportCharts } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import { useDisplay } from 'vuetify'
import { VExpansionPanels, VRow } from 'vuetify/components'
import { formatPeriod, formatShortDay } from '../../shared/dates.ts'
import ChartCard from './ChartCard.vue'
import { type ChartRows, type ChartView, flowData, lossData } from './charts.ts'
import { useReportView } from './report-view.ts'
import StepToggle from './StepToggle.vue'

const props = defineProps<{ charts: ReportCharts; from: string; to: string }>()
/** Раскрытые графики на телефоне. */
const opened = defineModel<string[]>('opened', { required: true })
const { mobile } = useDisplay()
const { t, locale } = useI18n()
const { view, adjust, linkTo, periodLink } = useReportView()
const language = computed(() => locale.value as Locale)

/** На телефоне месяц по дням мелкий, поэтому там его можно смотреть неделями. */
const canChoose = computed(() => mobile.value && props.charts.weekly !== null)
const rows = computed((): ChartRows => (canChoose.value && view.value.step === 'week' ? { step: 'week', parts: props.charts.weekly! } : props.charts))

/** Отрезок открывает свой день или период. Если он и есть открытый период, ведёт к подробностям, а не по кругу. */
const links = (details: RouteLocationRaw) => rows.value.parts.map(({ from, to }) => {
  if (from === props.from && to === props.to) return { text: t('report.openDetails'), to: details }
  const one = from === to
  return { text: t(one ? 'charts.openDay' : 'charts.openPeriod', { date: (one ? formatShortDay(from, language.value) : formatPeriod(from, to, language.value)) }), to: periodLink({ from, to }) }
})
const flow = computed((): ChartView => ({
  kind: 'bar', unit: 'kg', axis: t('report.date'), data: flowData(rows.value, view.value.group, language.value, t), links: links(linkTo({ view: 'tables', mode: 'total', section: undefined, detail: 'produced' })),
}))
const loss = computed((): ChartView => ({
  kind: 'line', unit: '%', axis: t('report.date'), data: lossData(rows.value, language.value, t), links: links(linkTo({ view: 'tables', mode: 'total', section: 'processing', detail: undefined })),
}))

const frame = computed(() => (mobile.value
  ? { is: VExpansionPanels, options: { multiple: true, modelValue: opened.value, 'onUpdate:modelValue': (names: string[]) => { opened.value = names } } }
  : { is: VRow, options: {} }))
</script>

<template>
  <component :is="frame.is" v-bind="frame.options">
    <ChartCard name="flow" :title="`${$t('charts.flow')}, kg`" :chart="flow">
      <v-btn-toggle
        :model-value="view.group" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.section')" @update:model-value="adjust({ group: $event })"
      >
        <v-btn value="finished">{{ $t('kind.finished') }}</v-btn>
        <v-btn value="lem">Mesin Lem</v-btn>
      </v-btn-toggle>
      <StepToggle v-if="canChoose" />
    </ChartCard>
    <ChartCard name="loss" :title="`${$t('report.processing')}, %`" :chart="loss"><StepToggle v-if="canChoose" /></ChartCard>
  </component>
</template>
