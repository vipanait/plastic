<script setup lang="ts">
import { useId } from 'vue'
import { useCountedIn, useQuantity } from '../../shared/numbers.ts'
import EntryNotes from './EntryNotes.vue'
import QuantityField from './QuantityField.vue'
import { type Draft, placeId, type Row } from './use-day.ts'

defineProps<{ rows: Row[]; sizesL: string; busy: boolean }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
const format = useQuantity()
const countedIn = useCountedIn()
const uid = useId()
const columns = ['in', 'out'] as const
/** Высота поля ввода: сообщение под одним полем не сдвигает остальное в строке. */
const line = { minHeight: '40px' }
/** Уже этого в поле не видно числа вроде «12.345,67». */
const fieldColumn = { width: '20%', minWidth: '168px' }
</script>

<template>
  <v-table>
    <thead>
      <tr>
        <th class="px-2" style="width: 34%">{{ $t('productForm.name') }}</th>
        <th class="text-end px-2">{{ $t('dayForm.opening') }}</th>
        <th class="px-2" :style="fieldColumn">{{ $t('dayForm.in') }}</th>
        <th class="px-2" :style="fieldColumn">{{ $t('dayForm.out') }}</th>
        <th class="text-end px-2">{{ $t('dayForm.closing') }}</th>
        <th class="px-2" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.product.id" style="vertical-align: top">
        <td class="text-break pa-2">
          <div class="font-weight-medium">{{ row.product.name }}</div>
          <!-- Место под отметку занято заранее, чтобы строка по возможности не меняла высоту во время ввода. -->
          <div class="d-flex flex-wrap align-center ga-2" style="min-height: 26px">
            <span :id="`${uid}-${row.product.id}`" class="text-medium-emphasis">{{ countedIn(row.product) }}</span>
            <v-chip v-if="row.changed" size="small" color="soft" variant="flat">{{ $t('dayForm.changed') }}</v-chip>
          </div>
          <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" @edit="$emit('edit', row.product.id, $event)" />
        </td>
        <td class="pa-2"><div class="d-flex align-center justify-end text-medium-emphasis" :style="line">{{ format(row.product.opening) }}</div></td>
        <td v-for="column in columns" :key="column" class="pa-2">
          <QuantityField
            :id="placeId(row.product.id, column)" :model-value="row.draft[column]" :describedby="`${uid}-${row.product.id}`" :label="`${row.product.name}: ${$t(`dayForm.${column}`)}`" :wrong="row.wrong[column]" :busy="busy" :column="column"
            :warnings="row.warnings.filter((warning) => warning.column === column).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })"
          />
        </td>
        <td class="pa-2" :class="{ 'text-error': row.shortage }">
          <div class="d-flex align-center justify-end font-weight-medium" :style="line">{{ row.closing === null ? '—' : format(row.closing) }}</div>
        </td>
        <td class="text-end pa-2">
          <v-btn :id="placeId(row.product.id, 'details')" variant="text" color="primary" class="px-2" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)">{{ $t('dayForm.details') }}</v-btn>
        </td>
      </tr>
    </tbody>
  </v-table>
</template>
