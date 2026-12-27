<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiChevronRight } from '@mdi/js'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatShortDay } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { useReportView } from './report-view.ts'

/** На что посмотреть за период. Материалы, даты и изменения считаются отдельно. */
const props = defineProps<{ from: string; to: string }>()
const { api } = useSession()
const { t, locale } = useI18n()
const { linkTo } = useReportView()
const { data, error, loading, load, reload } = useLoad(() => api.reportReview(props.from, props.to))
watch(() => [props.from, props.to].join(), reload, { immediate: true })
whenShown(load)

const items = computed(() => {
  if (!data.value) return []
  const { low, days, changes } = data.value
  const empty = days.filter((day) => day.status === 'empty').length
  const list = linkTo({ view: 'review' })
  return [
    { key: 'low', count: low, note: t('review.asOf', { date: formatShortDay(props.to, locale.value as Locale) }), to: linkTo({ view: 'stock', show: 'low' }) },
    { key: 'partial', count: days.length - empty, note: undefined, to: list },
    { key: 'noRecords', count: empty, note: undefined, to: list },
    { key: 'changes', count: changes, note: undefined, to: { ...list, hash: '#changes' } },
  ].filter(({ count }) => count > 0).map(({ count, ...item }) => ({ ...item, title: t(`review.${item.key}`, { n: count }, count) }))
})
</script>

<template>
  <v-card v-if="error || items.length > 0" flat border rounded="lg">
    <v-card-item><v-card-title tag="h2">{{ $t('review.title') }}</v-card-title></v-card-item>
    <!-- Ошибка не должна выглядеть так, будто смотреть не на что. -->
    <v-card-text v-if="error"><LoadError :text="error" :busy="loading" @retry="load" /></v-card-text>
    <v-list v-if="items.length > 0" class="pt-0">
      <v-list-item v-for="item in items" :key="item.key" :value="item.key" :to="item.to" :active="false" :title="item.title" :subtitle="item.note" :append-icon="mdiChevronRight" min-height="48" />
    </v-list>
  </v-card>
</template>
