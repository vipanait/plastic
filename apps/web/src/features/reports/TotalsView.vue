<script setup lang="ts">
import type { ReportProduct, TotalKey, TotalsReport } from '@plastic/contracts'
import { totalKeys } from '@plastic/domain'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'
import PeriodCharts from './PeriodCharts.vue'
import ProcessingTable from './ProcessingTable.vue'

const props = defineProps<{ report: TotalsReport }>()
/** Открытые таблицы. Хранятся снаружи: при смене месяца остаются открытыми. */
const opened = defineModel<string[]>('opened', { required: true })
const openedCharts = defineModel<string[]>('openedCharts', { required: true })
const { t } = useI18n()
const format = useQuantity()

const products = computed(() => new Map(props.report.products.map((product) => [product.id, product])))
const quantity = (product: ReportProduct, qty: string) => (product.unit === 'pack' ? t('report.packs', { n: format(qty) }) : format(qty))
const tables = computed(() => totalKeys.map((key: TotalKey) => ({
  key, kg: props.report.tables[key].kg, items: props.report.tables[key].items.map((item) => ({ ...item, product: products.value.get(item.product_id)! })),
})))
const lemKeys = ['produced', 'sold', 'to_pp_pack', 'longsong_pp', 'out_other', 'closing'] as const
</script>

<template>
  <div>
    <PeriodCharts v-model:opened="openedCharts" :report="report" class="mb-4" />
    <h2 class="text-title-large mb-2">{{ $t('report.tables') }}</h2>
    <v-expansion-panels v-model="opened" multiple>
      <v-expansion-panel value="lem" title="Mesin Lem, kg">
        <v-expansion-panel-text>
          <v-table>
            <tbody>
              <tr v-for="key in lemKeys" :key="key"><td>{{ $t(`lemTotal.${key}`) }}</td><td class="text-end">{{ format(report.lem[key]) }}</td></tr>
            </tbody>
          </v-table>
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel value="processing" :title="`${$t('report.processing')}, kg`">
        <v-expansion-panel-text>
          <template v-if="report.processing.length === 0">{{ $t('report.nothing') }}</template>
          <ProcessingTable v-else :rows="report.processing" />
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel v-for="table in tables" :key="table.key" :value="table.key">
        <v-expansion-panel-title>
          <span class="flex-grow-1">{{ $t(`total.${table.key}`) }}</span>
          <span class="text-no-wrap mx-4">{{ format(table.kg) }} kg</span>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <template v-if="table.items.length === 0">{{ $t('report.nothing') }}</template>
          <v-table v-else>
            <thead>
              <tr>
                <th>{{ $t('productForm.name') }}</th>
                <th class="text-end">{{ $t('report.quantity') }}</th>
                <th class="text-end">{{ $t('report.kg') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in table.items" :key="item.product_id">
                <td class="text-break">{{ item.product.name }}</td>
                <td class="text-end">{{ quantity(item.product, item.qty) }}</td>
                <td class="text-end">{{ format(item.kg) }}</td>
              </tr>
              <template v-if="table.key === 'out_other'">
                <tr v-for="row in report.reasons" :key="row.reason">
                  <td colspan="2">{{ $t('dayForm.reason') }}: {{ $t(`outReason.${row.reason}`) }}</td>
                  <td class="text-end">{{ format(row.kg) }}</td>
                </tr>
              </template>
              <tr class="font-weight-bold"><td colspan="2">{{ $t('report.total') }}</td><td class="text-end">{{ format(table.kg) }}</td></tr>
            </tbody>
          </v-table>
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel v-if="report.size_codes.length > 0" value="size_codes" :title="`${$t('report.sizeCodes')}, kg`">
        <v-expansion-panel-text>
          <v-table>
            <thead><tr><th>{{ $t('report.sizeCode') }}</th><th class="text-end">{{ $t('dayForm.closing') }}</th></tr></thead>
            <tbody>
              <tr v-for="row in report.size_codes" :key="row.code"><td>{{ row.code }}</td><td class="text-end">{{ format(row.closing) }}</td></tr>
            </tbody>
          </v-table>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </div>
</template>
