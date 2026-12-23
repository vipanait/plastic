<script setup lang="ts">
import { parseQuantity } from '@plastic/domain'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { useQuantity } from '../../shared/numbers.ts'

const props = defineProps<{ label: string; title?: string; hint?: string; wrong?: boolean | undefined; warnings?: string[]; busy?: boolean; steps?: boolean }>()
const text = defineModel<string>({ required: true })
const { t } = useI18n()
const { mobile } = useDisplay()
const format = useQuantity()
const STEP = 25

const value = computed(() => {
  try {
    return text.value.trim() === '' ? '0' : parseQuantity(text.value)
  } catch {
    return null
  }
})
const show = (next: string) => (next === '0' ? '' : format(next))
/** Показывает, как понято число: «1.500» — полторы тысячи. */
function settle() {
  if (value.value !== null && show(value.value) !== text.value) text.value = show(value.value)
}
const step = (by: number) => { text.value = show(String(Math.max(0, Math.round((Number(value.value ?? 0) + by) * 100) / 100))) }
const messages = computed(() => props.warnings ?? [])
const select = (event: FocusEvent) => (event.target as HTMLInputElement).select()
</script>

<template>
  <div class="d-flex align-start ga-2">
    <v-btn v-if="steps" variant="tonal" min-width="56" height="48" class="px-0" :disabled="busy" :aria-label="t('dayForm.minus', { column: label })" @click="step(-STEP)">−{{ STEP }}</v-btn>
    <v-text-field
      v-model="text" type="text" inputmode="decimal" autocomplete="off" variant="outlined" :density="mobile ? 'comfortable' : 'compact'" hide-details="auto" placeholder="0"
      :label="title" :aria-label="label" :hint="hint" :persistent-hint="Boolean(hint)" :disabled="busy" :error-messages="wrong ? t('error.INVALID_QUANTITY') : []" :messages="messages"
      :base-color="messages.length > 0 ? 'warning' : undefined" :color="messages.length > 0 ? 'warning' : undefined"
      @blur="settle" @focus="select"
    />
    <v-btn v-if="steps" variant="tonal" min-width="56" height="48" class="px-0" :disabled="busy" :aria-label="t('dayForm.plus', { column: label })" @click="step(STEP)">+{{ STEP }}</v-btn>
  </div>
</template>
