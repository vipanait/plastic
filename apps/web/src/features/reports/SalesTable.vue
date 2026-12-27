<script setup lang="ts">
import type { TotalsReport } from '@plastic/contracts'
import { shareOf } from '@plastic/domain'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { useQuantity } from '../../shared/numbers.ts'
import { useKept } from '../../shared/use-kept.ts'
import { useAmount } from './cover.ts'
import ProductLink from './ProductLink.vue'
import { useReportView } from './report-view.ts'

const props = defineProps<{ table: TotalsReport['tables']['sales']; products: Map<string, TotalsReport['products'][number]> }>()
const { n, t } = useI18n()
const { xs } = useDisplay()
const format = useQuantity()
const amount = useAmount()
const { view, adjust } = useReportView()
const TOP = 10
const byKg = (a: string, b: string) => Number(a) - Number(b)
const sortBy = useKept<{ key: string; order: 'asc' | 'desc' }[]>('salesSort', [{ key: 'kg', order: 'desc' }])

const percent = (share: string | null) => (share === null ? '–' : `${n(Number(share), { maximumFractionDigits: 1 })}%`)
/** Доля всегда от всех продаж, даже когда видна только часть. Равные остаются в порядке формы дня. */
const all = computed(() => props.table.items.map((item) => {
  const product = props.products.get(item.product_id)!
  const { unit } = product
  return { id: item.product_id, product, packs: unit === 'pack' ? amount(item.qty, unit) : '', qty: unit === 'pack' ? amount(item.qty, unit) : format(item.qty), kg: item.kg, share: percent(shareOf(item.kg, props.table.kg)) }
}))
const top = computed(() => view.value.top !== undefined && all.value.length > TOP)
const rows = computed(() => (top.value ? [...all.value].sort((a, b) => byKg(b.kg, a.kg)).slice(0, TOP) : all.value))
const headers = computed(() => [
  { key: 'product', title: t('productForm.name'), sortable: false },
  // На узком экране упаковки стоят под названием.
  ...(xs.value ? [] : [{ key: 'qty', title: t('report.quantity'), align: 'end' as const, sortable: false }]),
  { key: 'kg', title: t('report.kg'), align: 'end' as const, sort: byKg },
  { key: 'share', title: t('report.share'), align: 'end' as const, sortable: false },
])
</script>

<template>
  <div>
    <div v-if="all.length > TOP" class="d-flex flex-wrap align-center ga-4 mb-2">
      <v-btn-toggle
        :model-value="top ? 'top' : 'all'" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.show')"
        @update:model-value="adjust({ top: $event === 'top' ? '10' : undefined })"
      >
        <v-btn value="all">{{ $t('report.all') }}</v-btn>
        <v-btn value="top">{{ $t('report.top') }}</v-btn>
      </v-btn-toggle>
      <span v-if="top" role="status">{{ $t('report.shown', { n: rows.length, total: all.length }) }}</span>
    </div>
    <v-data-table v-model:sort-by="sortBy" :headers="headers" :items="rows" item-value="id" :items-per-page="-1" :mobile="false" must-sort hide-default-footer>
      <template #[`item.product`]="{ item }">
        <span class="text-break"><ProductLink :product="item.product" measure="out" /></span>
        <div v-if="xs && item.packs" class="text-body-small text-medium-emphasis">{{ item.packs }}</div>
      </template>
      <template #[`item.kg`]="{ item }">{{ format(item.kg) }}</template>
      <template #[`body.append`]>
        <tr class="font-weight-bold">
          <td :colspan="xs ? 1 : 2">{{ $t(top ? 'report.wholePeriod' : 'report.total') }}</td>
          <td class="text-end">{{ format(table.kg) }}</td>
          <td class="text-end">{{ percent(shareOf(table.kg, table.kg)) }}</td>
        </tr>
      </template>
    </v-data-table>
    <p class="text-body-small text-medium-emphasis mt-2">{{ $t('report.shareNote') }}</p>
  </div>
</template>
