<script setup lang="ts">
import type { Stock } from '@plastic/contracts'
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKept } from '../../shared/use-kept.ts'
import StockName from './StockName.vue'
import { useStockRow } from './use-stock-row.ts'

const props = defineProps<{ items: Stock['items']; /** Начало периода отчёта. */ from: string }>()
const { t } = useI18n()
const describe = useStockRow()
/** Раскрытые карточки. После «Назад» остаются раскрытыми. */
const opened = useKept<string[]>('stockCards', [])
const toggle = (id: string) => { opened.value = opened.value.includes(id) ? opened.value.filter((other) => other !== id) : [...opened.value, id] }
const cards = computed(() => props.items.map((item) => {
  const row = describe(item)
  const more = [
    [t('productForm.kind'), row.section], [t('stock.pack'), row.pack], [t('stock.inKg'), row.kg], [t('stock.lastCount'), row.lastCount], [t('stock.history'), row.history],
  ].filter((line): line is [string, string] => line[1] !== null)
  const main = [[t('dayForm.closing'), row.balance], [t('stock.perDay'), row.perDay], [t('stock.lastMove'), row.lastMove]].filter((line): line is [string, string] => line[1] !== null)
  return { item, cover: row.perDay === null ? null : row.cover, main, more, open: opened.value.includes(item.id) }
}))
</script>

<template>
  <div class="d-flex flex-column ga-3">
    <v-card v-for="card in cards" :key="card.item.id" flat border rounded="lg">
      <v-card-text class="pb-1">
        <div class="d-flex justify-space-between ga-4 mb-2 text-body-large font-weight-medium"><StockName :item="card.item" :from="from" /><span v-if="card.cover" class="text-end flex-shrink-0" style="max-width: 50%">{{ card.cover }}</span></div>
        <dl>
          <div v-for="[label, value] in card.open ? [...card.main, ...card.more] : card.main" :key="label" class="d-flex justify-space-between ga-4 py-1">
            <dt class="text-medium-emphasis">{{ label }}</dt><dd class="text-end">{{ value }}</dd>
          </div>
        </dl>
      </v-card-text>
      <v-card-actions class="pt-0">
        <v-btn color="primary" :append-icon="card.open ? mdiChevronUp : mdiChevronDown" :aria-expanded="card.open" :aria-label="`${$t('dayForm.details')}: ${card.item.name}`" @click="toggle(card.item.id)">{{ $t('dayForm.details') }}</v-btn>
      </v-card-actions>
    </v-card>
  </div>
</template>
