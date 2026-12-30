<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDisplay } from 'vuetify'
import DayCards from './DayCards.vue'
import DayTable from './DayTable.vue'
import type { Draft, Section } from './use-day.ts'

const props = defineProps<{ section: Section; sizesL: string; busy: boolean; searching: boolean; hint?: string | undefined }>()
defineEmits<{ edit: [id: string, change: Partial<Draft>]; details: [id: string] }>()
/** Между телефоном и широким экраном таблице тесно: в полях не видно чисел. Там тоже карточки. */
const { lgAndUp } = useDisplay()

/** Размеров сотни: без поиска видны только внесённые, а длинный список открывается частями. */
const STEP = 50
const all = ref(false)
const limit = ref(STEP)
const short = computed(() => (props.section.key === 'lem' || props.section.key === 'roll' || props.section.key === 'printing') && !props.searching && !all.value)
const found = computed(() => (short.value ? props.section.rows.filter((row) => row.listed) : props.section.rows))
const shown = computed(() => found.value.slice(0, limit.value))

defineExpose({
  /** Доводит список до нужной строки, если она в этом разделе. */
  reveal(id: string) {
    const place = () => found.value.findIndex((row) => row.product.id === id)
    if (place() < 0 && props.section.rows.some((row) => row.product.id === id)) all.value = true
    limit.value = Math.max(limit.value, Math.ceil((place() + 1) / STEP) * STEP)
  },
})
</script>

<template>
  <div>
    <v-alert v-if="hint" role="note" variant="tonal" density="compact" class="my-2" :text="hint" />
    <p v-if="short && found.length === 0" class="py-4">{{ $t('dayForm.findSize') }}</p>
    <component
      :is="lgAndUp ? DayTable : DayCards" v-else :rows="shown" :sizes-l="sizesL" :busy="busy" :printing="section.key === 'printing'"
      @edit="(id: string, change: Partial<Draft>) => $emit('edit', id, change)" @details="(id: string) => $emit('details', id)"
    />
    <v-btn v-if="short && found.length < section.rows.length" variant="text" color="primary" @click="all = true">
      {{ $t('dayForm.showAll', { n: section.rows.length }) }}
    </v-btn>
    <v-btn v-else-if="shown.length < found.length" variant="text" color="primary" @click="limit += STEP">{{ $t('dayForm.showMore') }}</v-btn>
  </div>
</template>
