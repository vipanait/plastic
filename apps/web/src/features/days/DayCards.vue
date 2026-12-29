<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue'
import { useCountedIn, useQuantity } from '../../shared/numbers.ts'
import EntryNotes from './EntryNotes.vue'
import QuantityField from './QuantityField.vue'
import { type Draft, placeId, type Row } from './use-day.ts'

const props = defineProps<{ rows: Row[]; sizesL: string; busy: boolean }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
const format = useQuantity()
const countedIn = useCountedIn()
const uid = useId()
const columns = ['in', 'out'] as const
/** Поле, где набирали последним: под ним кнопки −25 и +25. */
const active = ref('')
/** Свободное место над списком, px. Нужно, только когда страница у верхнего края и прокрутить её нельзя. */
const space = ref(0)
watch(() => props.rows.map((row) => row.product.id).join(), () => { space.value = 0 })
/** Кнопки переезжают, когда касание закончилось, а поле остаётся на месте. Иначе палец попал бы на «+25». */
function activate(key: string, event: FocusEvent) {
  const field = event.target as HTMLElement
  requestAnimationFrame(async () => {
    const before = field.getBoundingClientRect().top
    const moved = () => field.getBoundingClientRect().top - before
    active.value = key
    space.value = 0
    await nextTick()
    if (moved() !== 0) window.scrollBy(0, moved())
    space.value = Math.max(0, -moved())
  })
}
</script>

<template>
  <!-- Положение поля сохраняем сами, поэтому такая же помощь браузера выключена. -->
  <v-list style="overflow-anchor: none">
    <div :style="{ height: `${space}px` }" />
    <v-list-item v-for="row in rows" :key="row.product.id" class="px-0 py-3" border="b">
      <div class="d-flex align-start justify-space-between ga-2">
        <div>
          <div class="text-title-medium text-break">{{ row.product.name }}</div>
          <div :id="`${uid}-${row.product.id}`" class="text-body-medium text-medium-emphasis">{{ countedIn(row.product) }}</div>
        </div>
        <v-btn :id="placeId(row.product.id, 'details')" variant="text" color="primary" class="px-2" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)">{{ $t('dayForm.details') }}</v-btn>
      </div>
      <v-row density="compact" class="mt-2">
        <v-col v-for="column in columns" :key="column" cols="6">
          <QuantityField
            :id="placeId(row.product.id, column)" :model-value="row.draft[column]" :describedby="`${uid}-${row.product.id}`" :title="$t(`dayForm.${column}`)" :label="`${row.product.name}: ${$t(`dayForm.${column}`)}`"
            :wrong="row.wrong[column]" :busy="busy" :column="column" :steps="(row.product.kind === 'lem' || row.product.kind === 'roll') && active === `${row.product.id}:${column}`"
            :warnings="row.warnings.filter((warning) => warning.column === column).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })" @focus="activate(`${row.product.id}:${column}`, $event)"
          />
        </v-col>
      </v-row>
      <!-- Отметка и остаток стоят под полями: появляясь и переносясь, они не сдвигают поле под пальцем. -->
      <div class="d-flex flex-wrap align-center justify-space-between ga-2 mt-2">
        <span class="text-body-medium text-medium-emphasis">{{ $t('dayForm.opening') }} {{ format(row.product.opening) }}</span>
        <div class="d-flex align-center ga-2 ml-auto">
          <v-chip v-if="row.changed" size="small" color="soft" variant="flat">{{ $t('dayForm.changed') }}</v-chip>
          <span class="text-title-medium" :class="{ 'text-error': row.shortage }">{{ $t('dayForm.closing') }} {{ row.closing === null ? '—' : format(row.closing) }}</span>
        </div>
      </div>
      <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" class="mt-1" @edit="$emit('edit', row.product.id, $event)" />
    </v-list-item>
  </v-list>
</template>
