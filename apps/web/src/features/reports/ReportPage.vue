<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendar, mdiChevronLeft, mdiChevronRight, mdiDownload } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { formatDay, formatPeriod, formatShortDay } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { returnFocus } from '../../shared/return-focus.ts'
import { useLoad } from '../../shared/use-load.ts'
import { useKept } from '../../shared/use-kept.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayPickerDialog from '../days/DayPickerDialog.vue'
import DayReport from './DayReport.vue'
import ExportDialog from './ExportDialog.vue'
import PeriodFields from './PeriodFields.vue'
import PeriodReport from './PeriodReport.vue'
import { inPeriod, isPeriod, monthOf, monthPeriod, neighbour, periodKinds, periodOf, shiftMonth, type PeriodKind, type PeriodQuery, periodQuery } from './periods.ts'
import { forPeriod, useReportView, viewParams } from './report-view.ts'

const props = defineProps<{ query: PeriodQuery }>()
const { d, locale } = useI18n()
const router = useRouter()
const { mobile, xs } = useDisplay()
const { api } = useSession()

/** Сегодня по часам фабрики, а не устройства. */
const { data: today, loading: starting, error: startError, load: start } = useLoad(async () => (await api.listDays()).today)
onMounted(start)
whenShown(start)
const period = computed(() => (today.value ? periodOf(props.query, today.value) : null))

const { view } = useReportView()
/** Вкладка и её настройки остаются при смене периода. Месяц таблицы — только если он есть в новом периоде. */
function linkTo(query: Record<string, string>) {
  const next = periodOf(periodQuery(query), today.value!)
  const { month, ...rest } = view.value
  return { path: '/reports', query: { ...query, ...viewParams(forPeriod({ ...rest, month: month && inPeriod(month, next) ? month : undefined }, next.kind === 'day')) } }
}
const open = (kind: PeriodKind, date: string) => router.push(linkTo(kind === 'day' ? { date } : { period: kind, date }))
const openRange = (from: string, to: string) => linkTo({ period: 'range', from, to })
function choose(kind: PeriodKind) {
  const { date, from, to } = period.value!
  void (kind === 'range' ? router.push(openRange(from, to)) : open(kind, date))
}
const go = (by: 1 | -1) => open(period.value!.kind, neighbour(period.value!, by, today.value!))

/** Более старые месяцы открываются стрелкой. */
const LISTED = 36
const months = computed(() => {
  if (!today.value || !period.value) return []
  const recent = Array.from({ length: LISTED }, (_, back) => shiftMonth(monthOf(today.value!), -back))
  return [...new Set([...recent, monthOf(period.value.date)])].map((value) => ({ value, title: d(new Date(`${value}-01T00:00:00`), { month: 'long', year: 'numeric' }) }))
})

const from = ref('')
const to = ref('')
watch(period, (now) => { if (now) [from.value, to.value] = [now.from, now.to] }, { immediate: true })
// Каждая правка дат не должна становиться отдельным шагом кнопки «Назад».
watch([from, to], () => {
  if (period.value?.kind !== 'range' || !isPeriod(from.value, to.value, today.value!)) return
  if (from.value !== period.value.from || to.value !== period.value.to) void router.replace(openRange(from.value, to.value))
})
/** Пока даты введены неверно, прежний отчёт под ними не показываем. */
const ready = computed(() => period.value?.kind !== 'range' || isPeriod(from.value, to.value, today.value!))

const openedTables = useKept<string[]>('tables', [])
const openedCharts = useKept<string[]>('charts', [])
const shownTable = useKept<string | null>('shownTable', null)
// Без ссылки на таблицу следующая такая ссылка снова прокрутит к ней.
watch(() => view.value.section, (section) => { if (!section) shownTable.value = null })

const picking = ref(false)
function pick(date: string) {
  picking.value = false
  void open(period.value!.kind, date)
}
const exporting = ref(false)
returnFocus(exporting)
</script>

<template>
  <v-container>
    <div v-if="!mobile" class="d-flex align-center justify-space-between ga-4 mb-4">
      <h1 class="text-headline-small">{{ $t('nav.report') }}</h1>
      <v-btn v-if="period" color="primary" variant="tonal" min-height="48" :prepend-icon="mdiDownload" :disabled="!ready" @click="exporting = true">{{ $t('export.open') }}</v-btn>
    </div>
    <LoadError v-if="startError && !today" :text="startError" :busy="starting" @retry="start" />
    <LoadingState v-else-if="!today || !period" />
    <template v-else>
      <div class="d-flex flex-wrap align-start ga-4 mb-4">
        <v-btn-toggle
          :model-value="period.kind" mandatory variant="outlined" color="primary" divided :class="{ 'w-100': xs }" :aria-label="$t('report.kind')" @update:model-value="choose"
        >
          <v-btn v-for="kind in periodKinds" :key="kind" :value="kind" class="flex-grow-1">{{ $t(`report.${kind}`) }}</v-btn>
        </v-btn-toggle>
        <PeriodFields v-if="period.kind === 'range'" v-model:from="from" v-model:to="to" :today="today" class="w-100" style="max-width: 560px" />
        <div v-else class="d-flex align-center" :class="{ 'w-100': xs }">
          <v-btn :icon="mdiChevronLeft" variant="text" :aria-label="$t('report.previous')" @click="go(-1)" />
          <v-select
            v-if="period.kind === 'month'" :model-value="monthOf(period.date)" :items="months" :label="$t('report.month')" variant="outlined" density="comfortable"
            hide-details :width="xs ? undefined : 280" class="flex-grow-1" style="min-width: 0" @update:model-value="open('month', monthPeriod($event, today).to)"
          />
          <!-- Неделя на стыке годов не помещается в строку узкого телефона, поэтому подпись переносится. -->
          <v-btn v-else variant="text" size="large" height="auto" min-height="48" class="px-2 flex-shrink-1" :class="{ 'flex-grow-1': xs }" :prepend-icon="mdiCalendar" @click="picking = true">
            <span class="text-wrap">{{ period.kind === 'day' ? (mobile ? formatShortDay : formatDay)(period.date, locale as Locale) : formatPeriod(period.from, period.to, locale as Locale) }}</span>
          </v-btn>
          <v-btn :icon="mdiChevronRight" variant="text" :disabled="period.to >= today" :aria-label="$t('report.next')" @click="go(1)" />
        </div>
        <v-btn v-if="mobile" color="primary" variant="tonal" min-height="48" :class="{ 'w-100': xs }" :prepend-icon="mdiDownload" :disabled="!ready" @click="exporting = true">{{ $t('export.open') }}</v-btn>
      </div>

      <template v-if="ready">
        <DayReport v-if="period.kind === 'day'" :date="period.date" />
        <PeriodReport v-else v-model:opened-tables="openedTables" v-model:shown-table="shownTable" v-model:opened-charts="openedCharts" :from="period.from" :to="period.to" :month="period.kind === 'month'" />
      </template>

      <DayPickerDialog v-if="picking" v-model="picking" :today="today" :first-open="null" @pick="pick" />
      <ExportDialog v-if="exporting" :from="period.from" :to="period.to" :today="today" @close="exporting = false" />
    </template>
  </v-container>
</template>
