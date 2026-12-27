<script setup lang="ts">
import type { FlowGroup, FlowMetric, Locale } from '@plastic/contracts'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { formatPeriod, formatShortDay } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useQuantity } from '../../shared/numbers.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { useAmount } from './cover.ts'
import ProductLink from './ProductLink.vue'

/** Из каких позиций сложилось главное число. */
const props = defineProps<{ from: string; to: string; metric: FlowMetric; group: FlowGroup }>()
const { api } = useSession()
const { locale } = useI18n()
const { xs } = useDisplay()
const format = useQuantity()
const amount = useAmount()
const { data, error, loading, load, reload } = useLoad(() => api.reportDetails(props.from, props.to, props.metric, props.group))
watch(() => [props.from, props.to, props.metric, props.group].join(), reload, { immediate: true })
whenShown(load)

/** Самые большие первыми, равные — в порядке формы дня. */
const rows = computed(() => [...(data.value?.items ?? [])].sort((a, b) => Number(b.kg) - Number(a.kg)))
const measure = { produced: 'in', sold: 'out', closing: 'closing' } as const
const dates = computed(() => (props.metric === 'closing' ? formatShortDay(props.to, locale.value as Locale) : formatPeriod(props.from, props.to, locale.value as Locale)))
</script>

<template>
  <v-card flat border rounded="lg">
    <v-card-item>
      <v-card-title tag="h2" class="text-wrap">{{ $t(`charts.${metric}`) }} · {{ group === 'lem' ? 'Mesin Lem' : $t('kind.finished') }}</v-card-title>
      <v-card-subtitle class="text-wrap">{{ dates }}</v-card-subtitle>
    </v-card-item>
    <v-card-text>
      <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
      <LoadingState v-else-if="!data" />
      <template v-if="data">
        <p v-if="group === 'lem'" class="text-body-medium text-medium-emphasis mb-2">{{ $t('report.lemOnly') }}</p>
        <p v-if="rows.length === 0">{{ $t('report.noMoves') }}</p>
        <v-table v-else>
          <thead><tr><th>{{ $t('productForm.name') }}</th><th v-if="!xs" class="text-end">{{ $t('report.quantity') }}</th><th class="text-end">{{ $t('report.kg') }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="text-break py-2">
                <ProductLink :product="row" :measure="measure[metric]" />
                <!-- На узком экране упаковки стоят под названием. -->
                <div v-if="xs && row.unit === 'pack'" class="text-body-small text-medium-emphasis">{{ amount(row.qty, row.unit) }}</div>
              </td>
              <td v-if="!xs" class="text-end">{{ amount(row.qty, row.unit) }}</td>
              <td class="text-end">{{ format(row.kg) }}</td>
            </tr>
            <tr class="font-weight-bold"><td :colspan="xs ? 1 : 2">{{ $t('report.total') }}</td><td class="text-end">{{ format(data.kg) }}</td></tr>
          </tbody>
        </v-table>
      </template>
    </v-card-text>
  </v-card>
</template>
