<script setup lang="ts">
import { mdiDotsHorizontal } from '@mdi/js'
import { useQuantity } from '../../shared/numbers.ts'
import EntryNotes from './EntryNotes.vue'
import QuantityField from './QuantityField.vue'
import type { Draft, Row } from './use-day.ts'

defineProps<{ rows: Row[]; sizesL: string; busy: boolean }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
const format = useQuantity()
const columns = ['in', 'out'] as const
/** Высота поля ввода: сообщение под одним полем не сдвигает остальное в строке. */
const line = { minHeight: '40px' }
</script>

<template>
  <v-table>
    <thead>
      <tr>
        <th style="width: 34%">{{ $t('productForm.name') }}</th>
        <th class="text-end">{{ $t('dayForm.opening') }}</th>
        <th style="width: 20%">{{ $t('dayForm.in') }}</th>
        <th style="width: 20%">{{ $t('dayForm.out') }}</th>
        <th class="text-end">{{ $t('dayForm.closing') }}</th>
        <th />
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.product.id" style="vertical-align: top">
        <td class="text-break py-2">
          <div class="d-flex align-center" :style="line">{{ row.product.name }}</div>
          <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" @edit="$emit('edit', row.product.id, $event)" />
        </td>
        <td class="py-2"><div class="d-flex align-center justify-end" :style="line">{{ format(row.product.opening) }}</div></td>
        <td v-for="column in columns" :key="column" class="py-2">
          <QuantityField
            :model-value="row.draft[column]" :label="`${row.product.name}: ${$t(`dayForm.${column}`)}`" :wrong="row.wrong[column]" :busy="busy"
            :warnings="row.warnings.filter((warning) => warning.column === column).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })"
          />
        </td>
        <td class="py-2" :class="{ 'text-error': row.shortage }">
          <div class="d-flex align-center justify-end" :style="line">{{ row.closing === null ? '—' : format(row.closing) }}</div>
        </td>
        <td class="text-end py-2">
          <v-btn :icon="mdiDotsHorizontal" variant="text" density="comfortable" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)" />
        </td>
      </tr>
    </tbody>
  </v-table>
</template>
