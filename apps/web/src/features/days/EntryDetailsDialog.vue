<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCountedIn } from '../../shared/numbers.ts'
import QuantityField from './QuantityField.vue'
import type { Draft, Row } from './use-day.ts'

const props = defineProps<{ row: Row; busy: boolean }>()
const open = defineModel<boolean>({ required: true })
defineEmits<{ edit: [change: Partial<Draft>]; history: [] }>()
const { t } = useI18n()
const countedIn = useCountedIn()
const unitId = useId()
// Брак вносят приходом BS (PRD-12), поэтому для новых записей такой причины расхода нет. У старой записи его можно вернуть.
const hadDefect = computed(() => [props.row.draft.outReason, props.row.product.entry?.out_reason].includes('defect'))
const reasons = computed(() => (['longsong', 'remelt', 'other', ...(hadDefect.value ? ['defect' as const] : [])] as const)
  .map((value) => ({ value, title: t(`outReason.${value}`) })))
</script>

<template>
  <v-dialog v-model="open" max-width="440">
    <v-card>
      <template #title><span class="text-wrap text-break">{{ row.product.name }}</span></template>
      <template #subtitle><span :id="unitId">{{ countedIn(row.product) }}</span></template>
      <v-card-text class="d-flex flex-column ga-4">
        <QuantityField
          :model-value="row.draft.returned" :describedby="unitId" :title="$t('dayForm.returned')" :label="$t('dayForm.returned')" :hint="$t('dayForm.returnedHint')"
          :wrong="row.wrong.returned" :busy="busy" @update:model-value="$emit('edit', { returned: $event })"
        />
        <QuantityField
          :model-value="row.draft.outOther" :describedby="unitId" :title="$t('dayForm.outOther')" :label="$t('dayForm.outOther')" :hint="$t('dayForm.outOtherHint')"
          :wrong="row.wrong.outOther" :busy="busy" @update:model-value="$emit('edit', { outOther: $event })"
        />
        <v-select
          :model-value="row.draft.outReason" :items="reasons" :label="$t('dayForm.reason')" variant="outlined" density="compact" hide-details clearable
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
