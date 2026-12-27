<script setup lang="ts">
import type { ComparisonReport, ReportCharts } from '@plastic/contracts'
import { mdiChevronRight } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { type ReportView, useReportView } from './report-view.ts'

const props = defineProps<{ summary: ReportCharts['summary']; /** Пусто, если сравнение выключено или ещё не пришло. */ changes: ComparisonReport['changes'] }>()
const { xs } = useDisplay()
const { n, t } = useI18n()
const { linkTo } = useReportView()
/** Главные числа без дробной части: точные стоят в таблицах. */
const whole = (value: string) => n(Number(value), { maximumFractionDigits: 0 })

/** Рост и падение не раскрашены: хорошо это или плохо, решает администратор. */
const signed = (value: string, digits: number) => n(Number(value), { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero' })
function changeOf(group: 'finished' | 'lem', key: 'produced' | 'sold' | 'closing') {
  if (!props.changes) return undefined
  const change = props.changes[group][key]
  if (!change) return t('compare.noData')
  return change.percent === null ? `${signed(change.difference, 0)} kg` : `${signed(change.percent, 1)}%`
}
const lossChange = () => props.changes && (props.changes.loss ? `${signed(props.changes.loss.difference, 1)} ${t('compare.points')}` : '–')

const table = (change: Partial<ReportView>) => linkTo({ view: 'tables', mode: 'total', section: undefined, detail: undefined, product: undefined, q: '', top: undefined, ...change })
const stock = (part: 'finished' | 'lem_sale') => linkTo({ view: 'stock', part, q: '' })
/** Каждое число ведёт к позициям, из которых оно сложилось. */
const spoken = (title: string, { value, about, change }: { value: string; about: string; change?: string | null | undefined }) =>
  `${title}, ${about}: ${value}. ${change ? `${t('compare.change')}: ${change}. ` : ''}${t('report.openDetails')}`
const numbers = computed(() => {
  const { finished, lem, loss } = props.summary
  const both = (key: 'produced' | 'sold' | 'closing') => ({
    title: t(`charts.${key}`),
    main: { value: `${whole(finished[key])} kg`, about: t('kind.finished'), change: changeOf('finished', key), to: key === 'sold' ? table({ section: 'sales' }) : key === 'closing' ? stock('finished') : table({ detail: key, group: 'finished' }) },
    second: { value: `${whole(lem[key])} kg`, about: 'Mesin Lem', change: changeOf('lem', key), to: key === 'closing' ? stock('lem_sale') : table({ detail: key, group: 'lem' }) },
  })
  const processing = table({ section: 'processing' })
  return [
    both('produced'), both('sold'),
    {
      title: t('report.processing'),
      main: { value: loss.percent === null ? '–' : `${n(Number(loss.percent), { maximumFractionDigits: 1 })}%`, about: t('charts.percent'), change: lossChange(), to: processing },
      second: { value: `${whole(loss.kg)} kg`, about: t('report.loss'), change: undefined, to: processing },
    },
    both('closing'),
  ]
})
</script>

<template>
  <v-row density="comfortable">
    <v-col v-for="item in numbers" :key="item.title" cols="6" lg="3">
      <v-card flat border rounded="lg" class="h-100">
        <v-list-item :to="item.main.to" :active="false" class="pt-4 pb-2" :aria-label="spoken(item.title, item.main)">
          <h2 class="text-title-small text-medium-emphasis">{{ item.title }}</h2>
          <!-- На узком телефоне мельче: семизначное число не должно рваться посреди цифр. -->
          <div class="font-weight-medium" :class="xs ? 'text-title-large' : 'text-headline-small'">{{ item.main.value }}</div>
          <div class="d-flex justify-space-between text-body-small text-medium-emphasis">{{ item.main.about }}<v-icon :icon="mdiChevronRight" size="18" /></div>
          <div v-if="item.main.change" class="text-body-medium font-weight-medium text-primary">{{ item.main.change }}</div>
        </v-list-item>
        <v-divider class="mx-4" />
        <v-list-item :to="item.second.to" :active="false" class="pt-2 pb-3" :aria-label="spoken(item.title, item.second)">
          <div class="d-flex justify-space-between text-body-small">{{ item.second.about }}<v-icon :icon="mdiChevronRight" size="18" class="text-medium-emphasis" /></div>
          <div class="d-flex flex-wrap justify-space-between ga-1 text-body-medium font-weight-medium">
            {{ item.second.value }}<span v-if="item.second.change" class="text-primary">{{ item.second.change }}</span>
          </div>
        </v-list-item>
      </v-card>
    </v-col>
    <v-col cols="12" class="py-0 text-body-small text-medium-emphasis">{{ $t('charts.lemNote') }}</v-col>
  </v-row>
</template>
