<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useQuantity } from '../../shared/numbers.ts'
import EntryNotes from './EntryNotes.vue'
import QuantityField from './QuantityField.vue'
import type { Draft, Row } from './use-day.ts'

defineProps<{ rows: Row[]; sizesL: string; busy: boolean }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
const format = useQuantity()
const columns = ['in', 'out'] as const
/** Поле, где набирали последним: под ним кнопки −25 и +25. */
const active = ref('')
/** Кнопки переезжают, когда касание закончилось, а поле остаётся на месте. Иначе палец попал бы на «+25». */
function activate(key: string, event: FocusEvent) {
  const field = event.target as HTMLElement
  requestAnimationFrame(async () => {
    const before = field.getBoundingClientRect().top
    active.value = key
    await nextTick()
    const moved = field.getBoundingClientRect().top - before
    if (moved !== 0) window.scrollBy(0, moved)
  })
}
</script>

<template>
  <!-- Положение поля сохраняем сами, поэтому такая же помощь браузера выключена. -->
  <v-list style="overflow-anchor: none">
    <v-list-item v-for="row in rows" :key="row.product.id" class="px-0 py-3" border="b">
      <div class="d-flex align-center justify-space-between ga-2">
        <div>
          <div class="text-body-large text-break">{{ row.product.name }}</div>
          <div class="text-body-medium" :class="{ 'text-error': row.shortage }">
            {{ $t('dayForm.opening') }} {{ format(row.product.opening) }} → {{ $t('dayForm.closing') }} {{ row.closing === null ? '—' : format(row.closing) }}
          </div>
        </div>
        <v-btn variant="text" color="primary" class="px-2" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)">{{ $t('dayForm.details') }}</v-btn>
      </div>
      <v-row density="compact" class="mt-1">
        <v-col v-for="column in columns" :key="column" cols="6">
          <QuantityField
            :model-value="row.draft[column]" :title="$t(`dayForm.${column}`)" :label="`${row.product.name}: ${$t(`dayForm.${column}`)}`"
            :wrong="row.wrong[column]" :busy="busy" :column="column" :steps="row.product.kind === 'lem' && active === `${row.product.id}:${column}`"
            :warnings="row.warnings.filter((warning) => warning.column === column).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })" @focus="activate(`${row.product.id}:${column}`, $event)"
          />
        </v-col>
      </v-row>
      <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" class="mt-1" @edit="$emit('edit', row.product.id, $event)" />
    </v-list-item>
  </v-list>
</template>
