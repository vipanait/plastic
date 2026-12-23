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
</script>

<template>
  <v-list>
    <v-list-item v-for="row in rows" :key="row.product.id" class="px-0 py-3" border="b">
      <div class="d-flex align-center justify-space-between ga-2">
        <div>
          <div class="text-body-large text-break">{{ row.product.name }}</div>
          <div class="text-body-medium" :class="{ 'text-error': row.shortage }">
            {{ $t('dayForm.opening') }} {{ format(row.product.opening) }} → {{ $t('dayForm.closing') }} {{ row.closing === null ? '—' : format(row.closing) }}
          </div>
        </div>
        <v-btn :icon="mdiDotsHorizontal" variant="text" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)" />
      </div>
      <!-- У размеров по кнопке с каждой стороны, поэтому колонки идут друг под другом. -->
      <v-row density="compact" class="mt-1">
        <v-col v-for="column in columns" :key="column" :cols="row.product.kind === 'lem' ? 12 : 6">
          <QuantityField
            :model-value="row.draft[column]" :title="$t(`dayForm.${column}`)" :label="`${row.product.name}: ${$t(`dayForm.${column}`)}`"
            :wrong="row.wrong[column]" :busy="busy" :steps="row.product.kind === 'lem'"
            :warnings="row.warnings.filter((warning) => warning.column === column).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })"
          />
        </v-col>
      </v-row>
      <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" class="mt-1" @edit="$emit('edit', row.product.id, $event)" />
    </v-list-item>
  </v-list>
</template>
