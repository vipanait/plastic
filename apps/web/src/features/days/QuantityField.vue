<script setup lang="ts">
import { mdiTrayArrowDown, mdiTrayArrowUp } from '@mdi/js'
import { parseQuantity } from '@plastic/domain'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { useQuantity } from '../../shared/numbers.ts'

const props = defineProps<{ id?: string; label: string; title?: string; hint?: string; wrong?: boolean | undefined; warnings?: string[]; busy?: boolean
  /** Кнопки −25 и +25 под полем. */
  steps?: boolean
  /** Приход или расход: значок в поле не даёт их перепутать. */
  column?: 'in' | 'out'
  /** id текста рядом с полем, который читалка экрана прочтёт вместе с ним: единица измерения. */
  describedby?: string }>()
const emit = defineEmits<{ focus: [event: FocusEvent] }>()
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
const ownId = useId()
const fieldId = computed(() => props.id ?? ownId)
/** Свой aria-describedby заменяет тот, что ставит Vuetify, поэтому его сообщение под полем добавляем сами. */
const description = computed(() => {
  const shown = props.wrong || props.hint || messages.value.length > 0
  return [props.describedby, shown && `${fieldId.value}-messages`].filter(Boolean).join(' ') || undefined
})
const icons = { in: mdiTrayArrowDown, out: mdiTrayArrowUp }
function focused(event: FocusEvent) {
  (event.target as HTMLInputElement).select()
  emit('focus', event)
}
</script>

<template>
  <div>
    <!-- aria-labelledby от Vuetify указывает на короткую подпись «Masuk» и заслонил бы полное название поля. -->
    <v-text-field
      :id="fieldId" v-model="text" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" variant="outlined" :density="mobile ? 'comfortable' : 'compact'" hide-details="auto" placeholder="0"
      :prepend-inner-icon="column && icons[column]" :label="title" :aria-label="label" :aria-labelledby="undefined" :aria-describedby="description" :hint="hint" :persistent-hint="Boolean(hint)" :disabled="busy"
      :error-messages="wrong ? t('error.INVALID_QUANTITY') : []" :messages="messages"
      :base-color="messages.length > 0 ? 'warning' : undefined" :color="messages.length > 0 ? 'warning' : undefined"
      @blur="settle" @focus="focused"
    />
    <!-- Нажатие не забирает фокус: клавиатура телефона не прыгает. -->
    <div v-if="steps" class="d-flex ga-2 mt-2" @mousedown.prevent>
      <v-btn variant="tonal" min-width="0" min-height="48" class="flex-grow-1 px-0" :disabled="busy" :aria-label="t('dayForm.minus', { column: label })" @click="step(-STEP)">−{{ STEP }}</v-btn>
      <v-btn variant="tonal" min-width="0" min-height="48" class="flex-grow-1 px-0" :disabled="busy" :aria-label="t('dayForm.plus', { column: label })" @click="step(STEP)">+{{ STEP }}</v-btn>
    </div>
  </div>
</template>
