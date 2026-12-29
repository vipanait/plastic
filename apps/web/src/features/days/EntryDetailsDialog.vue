<script setup lang="ts">
import type { OutReason } from '@plastic/contracts'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCountedIn } from '../../shared/numbers.ts'
import QuantityField from './QuantityField.vue'
import { type Draft, placeId, type Row, type WrongField } from './use-day.ts'

const props = defineProps<{ row: Row; busy: boolean; /** Поле с ошибкой, ради которого открыли окно. */ goTo?: WrongField | undefined }>()
const open = defineModel<boolean>({ required: true })
defineEmits<{ edit: [change: Partial<Draft>]; history: [] }>()
const { t } = useI18n()
const countedIn = useCountedIn()
const unitId = useId()
// Брак вносят приходом BS (PRD-12), а у рулона он виден расходом (PRD-15). Причину, которая уже записана, можно вернуть всегда.
const reasons = computed(() => {
  const { product, draft } = props.row
  const usual: readonly OutReason[] = product.kind === 'roll' ? ['sablon', 'defect', 'other'] : ['longsong', 'remelt', 'other']
  const written = [draft.outReason, product.entry?.out_reason].filter((reason) => reason != null)
  return [...new Set([...usual, ...written])].map((value) => ({ value, title: t(`outReason.${value}`) }))
})
function focusWrong() {
  if (props.goTo && props.goTo !== 'parts') document.getElementById(placeId(props.row.product.id, props.goTo))?.focus()
}
</script>

<template>
  <v-dialog v-model="open" max-width="440" @after-enter="focusWrong">
    <v-card>
      <template #title><span class="text-wrap text-break">{{ row.product.name }}</span></template>
      <template #subtitle><span :id="unitId">{{ countedIn(row.product) }}</span></template>
      <v-card-text class="d-flex flex-column ga-4">
        <QuantityField
          :id="placeId(row.product.id, 'returned')" :model-value="row.draft.returned" :describedby="unitId" :title="$t('dayForm.returned')" :label="$t('dayForm.returned')" :hint="$t('dayForm.returnedHint')"
          :wrong="row.wrong.returned" :busy="busy" @update:model-value="$emit('edit', { returned: $event })"
        />
        <QuantityField
          :id="placeId(row.product.id, 'outOther')" :model-value="row.draft.outOther" :describedby="unitId" :title="$t('dayForm.outOther')" :label="$t('dayForm.outOther')" :hint="$t('dayForm.outOtherHint')"
          :wrong="row.wrong.outOther" :busy="busy" @update:model-value="$emit('edit', { outOther: $event })"
        />
        <v-select
          :id="placeId(row.product.id, 'reason')" :model-value="row.draft.outReason" :items="reasons" :label="$t('dayForm.reason')" variant="outlined" density="compact"
          hide-details="auto" :error-messages="row.wrong.reason ? $t('dayForm.noReason') : []" clearable
          :disabled="busy || !row.draft.outOther" @update:model-value="$emit('edit', { outReason: $event })"
        />
        <v-alert v-if="row.wrong.parts" type="error" variant="tonal" density="compact" :text="$t('error.INVALID_PARTS')" />
      </v-card-text>
      <template #actions>
        <v-btn @click="$emit('history')">{{ $t('history.open') }}</v-btn>
        <v-spacer />
        <v-btn color="primary" variant="flat" @click="open = false">{{ $t('dayForm.done') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
