<script setup lang="ts">
import type { ComparisonReport, Locale } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { formatPeriod } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import { datesBetween } from './periods.ts'
import { compared, useReportView } from './report-view.ts'

const props = defineProps<{ from: string; to: string; comparison: ComparisonReport | null; loading: boolean; error: string | null }>()
defineEmits<{ retry: [] }>()
const { t, locale } = useI18n()
const { xs } = useDisplay()
const { view, adjust } = useReportView()

const items = computed(() => (['none', ...compared] as const).map((value) => ({ value, title: t(`compare.${value}`) })))
const dates = ({ from, to }: { from: string; to: string }) => formatPeriod(from, to, locale.value as Locale)
const days = ({ from, to }: { from: string; to: string }) => { const n = datesBetween(from, to).length; return t('charts.days', { n }, n) }

/** Что с чем сравнили и чем эти периоды различаются. */
const notes = computed(() => {
  const { base, reason, changes } = props.comparison ?? {}
  if (reason) return [t(`compare.${reason}`)]
  if (!base || !changes) return []
  const lengths = [days(props), days(base)]
  return [
    t('compare.dates', { current: dates(props), base: dates(base) }),
    ...(lengths[0] === lengths[1] ? [] : [t('compare.lengths', { current: lengths[0], base: lengths[1] })]),
    ...([['finished', t('kind.finished')], ['lem', 'Mesin Lem']] as const).flatMap(([group, name]) => {
      const { since } = changes[group]
      return since ? [t('compare.since', { name, dates: dates({ from: since, to: since }) })] : []
    }),
  ]
})
</script>

<template>
  <div>
    <v-select
      :model-value="view.compare ?? 'none'" :items="items" :label="$t('compare.title')" variant="outlined" density="comfortable" hide-details :width="xs ? undefined : 280"
      @update:model-value="adjust({ compare: compared.find((value) => value === $event) })"
    />
    <v-progress-linear v-if="loading && !comparison" indeterminate color="primary" class="mt-2" :aria-label="$t('common.loading')" />
    <div aria-live="polite">
      <p v-for="note in notes" :key="note" class="text-body-medium text-medium-emphasis mt-2">{{ note }}</p>
    </div>
    <LoadError v-if="error" :text="error" :busy="loading" class="mt-2" @retry="$emit('retry')" />
  </div>
</template>
