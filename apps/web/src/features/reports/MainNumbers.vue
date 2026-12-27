<script setup lang="ts">
import type { ReportCharts } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'

const props = defineProps<{ summary: ReportCharts['summary'] }>()
const { xs } = useDisplay()
const { n, t } = useI18n()
/** Главные числа без дробной части: точные стоят в таблицах. */
const whole = (value: string) => n(Number(value), { maximumFractionDigits: 0 })

const numbers = computed(() => {
  const { finished, lem, loss } = props.summary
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
</script>

<template>
  <v-row density="comfortable">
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
</template>
