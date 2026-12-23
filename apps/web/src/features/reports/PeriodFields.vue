<script setup lang="ts">
import { useDisplay } from 'vuetify'
import { isPeriod } from './periods.ts'

defineProps<{ today: string; disabled?: boolean }>()
const from = defineModel<string>('from', { required: true })
const to = defineModel<string>('to', { required: true })
const { mobile } = useDisplay()
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div class="d-flex ga-4" :class="{ 'flex-column': mobile }">
      <v-text-field v-model="from" type="date" :max="today" :label="$t('export.from')" :disabled="disabled" variant="outlined" density="comfortable" hide-details />
      <v-text-field v-model="to" type="date" :max="today" :label="$t('export.to')" :disabled="disabled" variant="outlined" density="comfortable" hide-details />
    </div>
    <v-alert v-if="!isPeriod(from, to, today)" type="warning" variant="tonal" density="compact">{{ $t('export.wrongPeriod') }}</v-alert>
  </div>
</template>
