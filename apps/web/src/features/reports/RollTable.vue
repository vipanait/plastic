<script setup lang="ts">
import type { ReportProduct, TotalsReport } from '@plastic/contracts'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'
import ProductLink from './ProductLink.vue'
import { rollKeys } from './roll-keys.ts'

/** Рулоны по кодам толщины, ниже сырьё и отходы их производства (PRD-15). */
defineProps<{ roll: TotalsReport['roll']; products: Map<string, ReportProduct> }>()
const { t } = useI18n()
const format = useQuantity()
const quantity = (product: ReportProduct, qty: string) => (product.unit === 'pack' ? t('report.packs', { n: format(qty) }) : `${format(qty)} kg`)
</script>

<template>
  <v-table>
    <thead>
      <tr><th>{{ $t('report.sizeCode') }}</th><th v-for="key in rollKeys" :key="key" class="text-end">{{ $t(`rollTotal.${key}`) }}, kg</th></tr>
    </thead>
    <tbody>
      <tr v-for="row in roll.codes" :key="row.code"><td>{{ row.code }}</td><td v-for="key in rollKeys" :key="key" class="text-end">{{ format(row[key]) }}</td></tr>
      <tr class="font-weight-bold"><td>{{ $t('report.total') }}</td><td v-for="key in rollKeys" :key="key" class="text-end">{{ format(roll[key]) }}</td></tr>
    </tbody>
  </v-table>
  <v-table v-if="roll.items.length > 0" class="mt-4">
    <thead>
      <tr>
        <th>{{ $t('rollTotal.items') }}</th>
        <th class="text-end">{{ $t('dayForm.in') }}</th>
        <th class="text-end">{{ $t('dayForm.out') }}</th>
        <th class="text-end">{{ $t('dayForm.closing') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in roll.items" :key="item.product_id">
        <td class="text-break"><ProductLink :product="products.get(item.product_id)!" measure="in" /></td>
        <td v-for="key in (['in', 'out', 'closing'] as const)" :key="key" class="text-end text-no-wrap">{{ quantity(products.get(item.product_id)!, item[key]) }}</td>
      </tr>
    </tbody>
  </v-table>
</template>
