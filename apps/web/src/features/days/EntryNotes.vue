<script setup lang="ts">
import { useQuantity } from '../../shared/numbers.ts'
import type { Draft, Row } from './use-day.ts'

/** Всё, что не поместилось в колонки: возврат, другой расход, расчёт PP PACK, пересчёт и ошибки. */
defineProps<{ row: Row; sizesL: string; busy: boolean }>()
defineEmits<{ edit: [change: Partial<Draft>] }>()
const format = useQuantity()
</script>

<template>
  <div class="text-body-small">
    <div v-if="row.draft.returned">{{ $t('dayForm.returned') }}: {{ row.draft.returned }}</div>
    <div v-if="row.draft.outOther">{{ $t(row.draft.outReason ? `outReason.${row.draft.outReason}` : 'dayForm.outOther') }}: {{ row.draft.outOther }}</div>
    <template v-if="row.product.is_pp_pack">
      <div v-if="row.draft.inIsAuto">{{ $t('dayForm.autoIn') }}</div>
      <div v-else>
        {{ $t('dayForm.autoSum', { sum: format(sizesL) }) }}
        <v-btn variant="text" color="primary" :disabled="busy" @click="$emit('edit', { inIsAuto: true })">{{ $t('dayForm.useAuto') }}</v-btn>
      </div>
    </template>
    <div v-if="row.product.count !== null">{{ $t('dayForm.counted', { qty: format(row.product.count) }) }}</div>
    <div v-if="row.shortage" class="text-error">{{ $t('dayForm.shortage', { qty: format(row.shortage) }) }}</div>
    <div v-if="row.wrong.reason" class="text-error">{{ $t('dayForm.noReason') }}</div>
    <div v-if="row.wrong.parts" class="text-error">{{ $t('error.INVALID_PARTS') }}</div>
  </div>
</template>
