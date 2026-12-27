<script setup lang="ts">
import type { Stock } from '@plastic/contracts'
import { computed } from 'vue'
import StockName from './StockName.vue'
import { useStockRow } from './use-stock-row.ts'

const props = defineProps<{ items: Stock['items']; /** Начало периода отчёта. */ from: string }>()
const describe = useStockRow()
const rows = computed(() => props.items.map((item) => ({ item, ...describe(item) })))
</script>

<template>
  <v-table>
    <thead>
      <tr>
        <th>{{ $t('productForm.name') }}</th><th class="text-end">{{ $t('dayForm.closing') }}</th><th class="text-end">{{ $t('stock.perDay') }}</th>
        <th class="text-end">{{ $t('stock.lastMove') }}</th><th class="text-end">{{ $t('stock.lastCount') }}</th><th class="text-end">{{ $t('stock.cover') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.item.id">
        <td class="py-2"><StockName :item="row.item" :from="from" /><div class="text-body-small text-medium-emphasis">{{ row.section }}<template v-if="row.pack"> · {{ row.pack }}</template></div></td>
        <td class="text-end text-no-wrap">{{ row.balance }}<div v-if="row.kg" class="text-body-small text-medium-emphasis">{{ row.kg }}</div></td>
        <td class="text-end">{{ row.perDay ?? '–' }}<div v-if="row.history" class="text-body-small text-medium-emphasis">{{ row.history }}</div></td>
        <td class="text-end text-no-wrap">{{ row.lastMove }}</td>
        <td class="text-end text-no-wrap">{{ row.lastCount }}</td>
        <td class="text-end font-weight-medium">{{ row.cover }}</td>
      </tr>
    </tbody>
  </v-table>
</template>
