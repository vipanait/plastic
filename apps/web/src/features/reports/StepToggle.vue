<script setup lang="ts">
import { useReportView } from './report-view.ts'

/** Дни или недели на графике. Числа для обоих уже загружены. */
const { view, adjust } = useReportView()
</script>

<template>
  <v-btn-toggle
    :model-value="view.step ?? 'day'" mandatory variant="outlined" color="primary" divided :aria-label="$t('charts.step')"
    @update:model-value="adjust({ step: $event === 'week' ? 'week' : undefined })"
  >
    <v-btn value="day">{{ $t('charts.byDay') }}</v-btn>
    <v-btn value="week">{{ $t('charts.byWeek') }}</v-btn>
  </v-btn-toggle>
</template>
