<script setup lang="ts">
import type { ReportProduct, TotalKey, TotalsReport } from '@plastic/contracts'
import { totalKeys } from '@plastic/domain'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'
import ProcessingTable from './ProcessingTable.vue'

const props = defineProps<{ report: TotalsReport }>()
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
  <v-row>
    <v-col cols="12" lg="6">
      <v-card variant="outlined" title="Mesin Lem, kg">
        <v-table>
          <tbody>
            <tr v-for="key in lemKeys" :key="key"><td>{{ $t(`lemTotal.${key}`) }}</td><td class="text-end">{{ format(report.lem[key]) }}</td></tr>
          </tbody>
        </v-table>
      </v-card>
    </v-col>
    <v-col cols="12" lg="6">
      <v-card variant="outlined" :title="`${$t('report.processing')}, kg`">
        <v-card-text v-if="report.processing.length === 0">{{ $t('report.nothing') }}</v-card-text>
        <ProcessingTable v-else :rows="report.processing" />
      </v-card>
    </v-col>
    <v-col v-for="table in tables" :key="table.key" cols="12" lg="6">
      <v-card variant="outlined" :title="$t(`total.${table.key}`)">
        <v-card-text v-if="table.items.length === 0">{{ $t('report.nothing') }}</v-card-text>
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
      </v-card>
    </v-col>
    <v-col v-if="report.size_codes.length > 0" cols="12" lg="6">
      <v-card variant="outlined" :title="`${$t('report.sizeCodes')}, kg`">
        <v-table>
          <thead><tr><th>{{ $t('report.sizeCode') }}</th><th class="text-end">{{ $t('dayForm.closing') }}</th></tr></thead>
          <tbody>
            <tr v-for="row in report.size_codes" :key="row.code"><td>{{ row.code }}</td><td class="text-end">{{ format(row.closing) }}</td></tr>
          </tbody>
        </v-table>
      </v-card>
    </v-col>
  </v-row>
</template>
