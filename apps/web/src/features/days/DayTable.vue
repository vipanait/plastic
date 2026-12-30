<script setup lang="ts">
import { computed, useId } from 'vue'
import { useCountedIn, useQuantity } from '../../shared/numbers.ts'
import EntryNotes from './EntryNotes.vue'
import QuantityField from './QuantityField.vue'
import { type Draft, placeId, type Row } from './use-day.ts'

const props = defineProps<{ rows: Row[]; sizesL: string; busy: boolean; /** Рулоны на печать: одно поле, остальное в другом этапе. */ printing: boolean }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
const format = useQuantity()
const countedIn = useCountedIn()
const uid = useId()
const columns = computed(() => (props.printing ? (['outOther'] as const) : (['in', 'out'] as const)))
/** Причина у расхода одна: если она уже другая, печать сюда не внести. */
const taken = ({ product }: Row) => props.printing && product.entry?.out_reason != null && product.entry.out_reason !== 'sablon'
const titleOf = (column: 'in' | 'out' | 'outOther') => (column === 'outOther' ? 'stages.toPrint' : `dayForm.${column}`)
/** Высота поля ввода: сообщение под одним полем не сдвигает остальное в строке. */
const line = { minHeight: '40px' }
/** Уже этого в поле не видно числа вроде «12.345,67». */
const fieldColumn = { width: '20%', minWidth: '168px' }
</script>

<template>
  <v-table fixed-header>
    <thead>
      <tr>
        <th class="px-2" style="width: 34%">{{ $t('productForm.name') }}</th>
        <th class="text-end px-2">{{ $t('dayForm.opening') }}</th>
        <th v-for="column in columns" :key="column" class="px-2" :style="fieldColumn">{{ $t(titleOf(column)) }}</th>
        <th v-if="printing" class="text-end px-2">{{ $t('stages.outAll') }}</th>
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
          <div v-if="taken(row)" class="text-body-small">{{ $t('stages.printTaken') }}</div>
          <EntryNotes :row="row" :sizes-l="sizesL" :busy="busy" @edit="$emit('edit', row.product.id, $event)" />
        </td>
        <td class="pa-2"><div class="d-flex align-center justify-end text-medium-emphasis" :style="line">{{ format(row.product.opening) }}</div></td>
        <td v-for="column in columns" :key="column" class="pa-2">
          <QuantityField
            :id="placeId(row.product.id, column)" :model-value="row.draft[column]" :describedby="`${uid}-${row.product.id}`" :label="`${row.product.name}: ${$t(titleOf(column))}`" :wrong="row.wrong[column]" :busy="busy || taken(row)" :column="column === 'in' ? 'in' : 'out'"
            :warnings="row.warnings.filter((warning) => warning.column === (column === 'in' ? 'in' : 'out')).map((warning) => $t(`warning.${warning.code}`))"
            @update:model-value="$emit('edit', row.product.id, { [column]: $event })"
          />
        </td>
        <td v-if="printing" class="pa-2"><div class="d-flex align-center justify-end" :style="line">{{ row.draft.out || format('0') }}</div></td>
        <td class="pa-2" :class="{ 'text-error': row.shortage }">
          <div class="d-flex align-center justify-end font-weight-medium" :style="line">{{ row.closing === null ? '—' : format(row.closing) }}</div>
        </td>
        <td class="text-end pa-2">
          <v-btn v-if="!printing" :id="placeId(row.product.id, 'details')" variant="text" color="primary" class="px-2" :aria-label="`${row.product.name}: ${$t('dayForm.details')}`" @click="$emit('details', row.product.id)">{{ $t('dayForm.details') }}</v-btn>
        </td>
      </tr>
    </tbody>
  </v-table>
</template>

<style scoped>
/* Прокручивается страница, а не таблица: заголовок держится под верхней панелью, и видно, где приход, а где расход. */
.v-table :deep(.v-table__wrapper) {
  overflow: visible;
}
.v-table--fixed-header :deep(.v-table__wrapper > table > thead) {
  top: var(--v-layout-top);
}
/* Под заголовком браузер не оставит поле, на которое перешли с клавиатуры. */
td :deep(:is(input, button)) {
  scroll-margin-top: 72px;
}
</style>
