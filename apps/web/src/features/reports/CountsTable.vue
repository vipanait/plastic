<script setup lang="ts">
import type { Locale, TotalsReport } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatShortDay } from '../../shared/dates.ts'
import { useDifference, useQuantity, useUnit } from '../../shared/numbers.ts'

const props = defineProps<{ report: TotalsReport }>()
const { locale } = useI18n()
const format = useQuantity()
const signed = useDifference()
const unitOf = useUnit()
const products = computed(() => new Map(props.report.products.map((product) => [product.id, product])))
/** Начальных остатков после переноса из Excel сотни, поэтому показываем только их число. */
const corrections = computed(() => props.report.counts.filter((count) => count.expected !== null))
const initial = computed(() => props.report.counts.length - corrections.value.length)
</script>

<template>
  <v-card flat border rounded="lg" :title="$t('report.counts')">
    <v-card-text v-if="initial > 0">{{ $t('report.initialCount', { n: initial }) }}</v-card-text>
    <v-table v-if="corrections.length > 0">
      <thead>
        <tr>
          <th>{{ $t('report.date') }}</th>
          <th>{{ $t('productForm.name') }}</th>
          <th>{{ $t('productForm.unit') }}</th>
          <th class="text-end">{{ $t('report.expected') }}</th>
          <th class="text-end">{{ $t('count.actual') }}</th>
          <th class="text-end">{{ $t('count.difference') }}</th>
          <th>{{ $t('count.note') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="count in corrections" :key="`${count.product_id} ${count.date}`">
          <td class="text-no-wrap">{{ formatShortDay(count.date, locale as Locale) }}</td>
          <td>{{ products.get(count.product_id)!.name }}</td>
          <td>{{ unitOf(products.get(count.product_id)!) }}</td>
          <td class="text-end">{{ format(count.expected!) }}</td>
          <td class="text-end">{{ format(count.qty) }}</td>
          <td class="text-end font-weight-medium">{{ signed(count.difference!) }}</td>
          <td>{{ count.note }}</td>
        </tr>
      </tbody>
    </v-table>
  </v-card>
</template>
