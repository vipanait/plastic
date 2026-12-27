<script setup lang="ts">
import type { Locale, ReportCharts } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { VExpansionPanels, VRow } from 'vuetify/components'
import ChartCard from './ChartCard.vue'
import { type ChartView, flowData, lossData } from './charts.ts'
import { useReportView } from './report-view.ts'

const props = defineProps<{ charts: ReportCharts }>()
/** Раскрытые графики на телефоне. */
const opened = defineModel<string[]>('opened', { required: true })
const { mobile } = useDisplay()
const { t, locale } = useI18n()
const { view, adjust } = useReportView()
const language = computed(() => locale.value as Locale)

const flow = computed((): ChartView => ({ kind: 'bar', unit: 'kg', axis: t('report.date'), data: flowData(props.charts, view.value.group, language.value, t) }))
const loss = computed((): ChartView => ({ kind: 'line', unit: '%', axis: t('report.date'), data: lossData(props.charts, language.value, t) }))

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
    </ChartCard>
    <ChartCard name="loss" :title="`${$t('report.processing')}, %`" :chart="loss" />
  </component>
</template>
