<script setup lang="ts">
import type { ReportCharts } from '@plastic/contracts'
import { mdiChevronRight } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { type ReportView, useReportView } from './report-view.ts'

const props = defineProps<{ summary: ReportCharts['summary'] }>()
const { xs } = useDisplay()
const { n, t } = useI18n()
const { linkTo } = useReportView()
/** Главные числа без дробной части: точные стоят в таблицах. */
const whole = (value: string) => n(Number(value), { maximumFractionDigits: 0 })

const table = (change: Partial<ReportView>) => linkTo({ view: 'tables', mode: 'total', section: undefined, detail: undefined, product: undefined, q: '', top: undefined, ...change })
/** Каждое число ведёт к позициям, из которых оно сложилось. */
const numbers = computed(() => {
  const { finished, lem, loss } = props.summary
  const both = (key: 'produced' | 'sold' | 'closing') => ({
    title: t(`charts.${key}`),
    main: { value: `${whole(finished[key])} kg`, about: t('kind.finished'), to: key === 'sold' ? table({ section: 'sales' }) : table({ detail: key, group: 'finished' }) },
    second: { value: `${whole(lem[key])} kg`, about: 'Mesin Lem', to: table({ detail: key, group: 'lem' }) },
  })
  const processing = table({ section: 'processing' })
  return [
    both('produced'), both('sold'),
    {
      title: t('report.processing'),
      main: { value: loss.percent === null ? '–' : `${n(Number(loss.percent), { maximumFractionDigits: 1 })}%`, about: t('charts.percent'), to: processing },
      second: { value: `${whole(loss.kg)} kg`, about: t('report.loss'), to: processing },
    },
    both('closing'),
  ]
})
</script>

<template>
  <v-row density="comfortable">
    <v-col v-for="item in numbers" :key="item.title" cols="6" lg="3">
      <v-card flat border rounded="lg" class="h-100">
        <v-list-item :to="item.main.to" :active="false" class="pt-4 pb-2" :aria-label="`${item.title}, ${item.main.about}: ${item.main.value}. ${$t('report.openDetails')}`">
          <h2 class="text-title-small text-medium-emphasis">{{ item.title }}</h2>
          <!-- На узком телефоне мельче: семизначное число не должно рваться посреди цифр. -->
          <div class="font-weight-medium" :class="xs ? 'text-title-large' : 'text-headline-small'">{{ item.main.value }}</div>
          <div class="d-flex justify-space-between text-body-small text-medium-emphasis">{{ item.main.about }}<v-icon :icon="mdiChevronRight" size="18" /></div>
        </v-list-item>
        <v-divider class="mx-4" />
        <v-list-item :to="item.second.to" :active="false" class="pt-2 pb-3" :aria-label="`${item.title}, ${item.second.about}: ${item.second.value}. ${$t('report.openDetails')}`">
          <div class="d-flex justify-space-between text-body-small">{{ item.second.about }}<v-icon :icon="mdiChevronRight" size="18" class="text-medium-emphasis" /></div>
          <div class="text-body-medium font-weight-medium">{{ item.second.value }}</div>
        </v-list-item>
      </v-card>
    </v-col>
    <v-col cols="12" class="py-0 text-body-small text-medium-emphasis">{{ $t('charts.lemNote') }}</v-col>
  </v-row>
</template>
