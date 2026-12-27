<script setup lang="ts">
import type { Locale, TotalsReport } from '@plastic/contracts'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { VExpansionPanels, VRow } from 'vuetify/components'
import ChartCard from './ChartCard.vue'
import { type ChartView, flowData, lossData, sizeCodeData, stockData, topSalesData } from './charts.ts'

const props = defineProps<{ report: TotalsReport }>()
/** Раскрытые графики на телефоне. Хранятся снаружи: при смене месяца остаются раскрытыми. */
const opened = defineModel<string[]>('opened', { required: true })
const { mobile, xs } = useDisplay()
const { n, t, locale } = useI18n()
/** Главные числа без дробной части: точные стоят в таблицах. */
const whole = (value: string) => n(Number(value), { maximumFractionDigits: 0 })
const language = computed(() => locale.value as Locale)

const numbers = computed(() => {
  const { finished, lem, loss } = props.report.charts.summary
  const both = (key: 'produced' | 'sold' | 'closing') => ({
    value: `${whole(finished[key])} kg`, about: t('kind.finished'), second: 'Mesin Lem', secondValue: `${whole(lem[key])} kg`,
  })
  return [
    { title: t('charts.produced'), ...both('produced') },
    { title: t('charts.sold'), ...both('sold') },
    {
      title: t('report.processing'), value: loss.percent === null ? '–' : `${n(Number(loss.percent), { maximumFractionDigits: 1 })}%`, about: t('charts.percent'),
      second: t('report.loss'), secondValue: `${whole(loss.kg)} kg`,
    },
    { title: t('charts.closing'), ...both('closing') },
  ]
})

const group = ref<'finished' | 'lem'>('finished')
/** Сырьё с запасом на годы не должно сжимать столбцы того, что кончается. */
const MAX_DAYS = 90
const loss = computed((): ChartView => ({ kind: 'line', unit: '%', axis: t('report.date'), data: lossData(props.report.charts, language.value, t) }))
const flow = computed((): ChartView => ({ kind: 'bar', unit: 'kg', axis: t('report.date'), data: flowData(props.report.charts, group.value, language.value, t) }))
const stock = computed((): ChartView => ({
  kind: 'bar', horizontal: true, unit: t('charts.days'), axis: t('productForm.name'), hint: t('charts.stockHint'),
  max: props.report.charts.stock.some(({ days }) => days > MAX_DAYS) ? MAX_DAYS : undefined,
  data: stockData(props.report.charts, t('charts.days'), (name, days) => `${name}: ${n(days)} ${t('charts.days')}`),
}))
const topSales = computed((): ChartView => ({ kind: 'bar', horizontal: true, unit: 'kg', axis: t('productForm.name'), data: topSalesData(props.report, t('total.sales')) }))
const sizeCodes = computed((): ChartView => ({ kind: 'bar', unit: 'kg', axis: t('report.sizeCode'), data: sizeCodeData(props.report, t('dayForm.closing')) }))

const frame = computed(() => (mobile.value
  ? { is: VExpansionPanels, options: { multiple: true, modelValue: opened.value, 'onUpdate:modelValue': (names: string[]) => { opened.value = names } } }
  : { is: VRow, options: {} }))
</script>

<template>
  <div>
    <v-row density="comfortable" class="mb-2">
      <v-col v-for="item in numbers" :key="item.title" cols="6" lg="3">
        <v-card flat border rounded="lg" class="h-100">
          <v-card-text>
            <h2 class="text-title-small text-medium-emphasis">{{ item.title }}</h2>
            <!-- На узком телефоне мельче: семизначное число не должно рваться посреди цифр. -->
            <div class="font-weight-medium" :class="xs ? 'text-title-large' : 'text-headline-small'">{{ item.value }}</div>
            <div class="text-body-small text-medium-emphasis">{{ item.about }}</div>
            <v-divider class="my-2" />
            <div class="text-body-small">{{ item.second }}</div>
            <div class="text-body-medium font-weight-medium">{{ item.secondValue }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" class="py-0 text-body-small text-medium-emphasis">{{ $t('charts.lemNote') }}</v-col>
    </v-row>
    <component :is="frame.is" v-bind="frame.options">
      <ChartCard name="loss" :title="`${$t('report.processing')}, %`" :chart="loss" />
      <ChartCard name="flow" :title="`${$t('charts.flow')}, kg`" :chart="flow">
        <v-btn-toggle v-model="group" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.section')">
          <v-btn value="finished">{{ $t('kind.finished') }}</v-btn>
          <v-btn value="lem">Mesin Lem</v-btn>
        </v-btn-toggle>
      </ChartCard>
      <ChartCard name="stock" :title="$t('charts.stock')" :chart="stock" />
      <ChartCard name="topSales" :title="`${$t('charts.topSales')}, kg`" :chart="topSales" />
      <ChartCard name="sizeCodes" :title="`${$t('report.sizeCodes')}, kg`" :chart="sizeCodes" wide />
    </component>
  </div>
</template>
