<script setup lang="ts">
import type { ReportSection } from '@plastic/contracts'
import { mdiChevronLeft, mdiChevronRight, mdiDownload } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useLoad } from '../../shared/use-load.ts'
import { useSession } from '../auth/session.ts'
import CountsTable from './CountsTable.vue'
import DaysGrid from './DaysGrid.vue'
import ExportDialog from './ExportDialog.vue'
import { monthOf, monthPeriod, shiftMonth } from './months.ts'
import TotalsView from './TotalsView.vue'

/** ГГГГ-ММ. Без месяца — текущий. */
const props = defineProps<{ month?: string | undefined }>()
const { t, d } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api } = useSession()

/** Сегодня по часам фабрики, а не устройства. */
const { data: today, loading: starting, error: startError, load: start } = useLoad(async () => (await api.listDays()).today)
const month = computed(() => {
  if (!today.value) return null
  const current = monthOf(today.value)
  return props.month && props.month <= current ? props.month : current
})
const period = computed(() => (month.value && today.value ? monthPeriod(month.value, today.value) : null))

const totals = useLoad(() => api.reportTotals(period.value!.from, period.value!.to))
const tab = ref<'totals' | 'days'>('totals')
const section = ref<ReportSection>('jenis')
const days = useLoad(() => api.reportDays(period.value!.from, period.value!.to, section.value))
const { data: totalsData, error: totalsError, loading: totalsLoading } = totals
const { data: daysData, error: daysError, loading: daysLoading } = days

onMounted(start)
watch(period, (now) => { if (now) void totals.reload() })
watch([period, tab, section], () => { if (period.value && tab.value === 'days') void days.reload() })

const go = (next: string) => router.push({ path: '/reports/month', query: { month: next } })
const months = computed(() => Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1).padStart(2, '0'), title: d(new Date(2026, index, 1), { month: 'long' }),
})))
const YEARS = 6
const years = computed(() => Array.from({ length: YEARS }, (_, back) => String(Number((today.value ?? '2026').slice(0, 4)) - back)))
const exporting = ref(false)
</script>

<template>
  <v-container>
    <div v-if="!mobile" class="d-flex align-center justify-space-between mb-4">
      <h1 class="text-headline-medium">{{ $t('nav.monthReport') }}</h1>
      <v-btn color="primary" variant="flat" :prepend-icon="mdiDownload" :disabled="!period" @click="exporting = true">{{ $t('export.open') }}</v-btn>
    </div>
    <LoadError v-if="startError" :text="startError" :busy="starting" @retry="start" />
    <LoadingState v-else-if="!today || !month || !period" />
    <template v-else>
      <div class="d-flex align-center ga-2 mb-4">
        <v-btn :icon="mdiChevronLeft" variant="text" :aria-label="$t('report.previousMonth')" @click="go(shiftMonth(month, -1))" />
        <v-select
          :model-value="month.slice(5)" :items="months" :label="$t('report.month')" variant="outlined" density="comfortable" hide-details max-width="200"
          @update:model-value="go(`${month.slice(0, 4)}-${$event}`)"
        />
        <v-select
          :model-value="month.slice(0, 4)" :items="years" :label="$t('report.year')" variant="outlined" density="comfortable" hide-details max-width="120"
          @update:model-value="go(`${$event}-${month.slice(5)}`)"
        />
        <v-btn :icon="mdiChevronRight" variant="text" :disabled="month >= monthOf(today)" :aria-label="$t('report.nextMonth')" @click="go(shiftMonth(month, 1))" />
      </div>
      <v-btn v-if="mobile" block color="primary" variant="flat" class="mb-4" :prepend-icon="mdiDownload" @click="exporting = true">{{ $t('export.open') }}</v-btn>

      <v-tabs v-model="tab" color="primary" class="mb-4">
        <v-tab value="totals">{{ $t('report.totals') }}</v-tab>
        <v-tab value="days">{{ $t('report.byDays') }}</v-tab>
      </v-tabs>

      <template v-if="tab === 'totals'">
        <LoadError v-if="totalsError" :text="totalsError" :busy="totalsLoading" @retry="totals.load" />
        <LoadingState v-else-if="!totalsData" />
        <TotalsView v-else :report="totalsData" />
      </template>
      <template v-else>
        <v-btn-toggle v-model="section" mandatory variant="outlined" color="primary" divided class="mb-4" :aria-label="t('report.section')">
          <v-btn value="jenis">Jenis Barang</v-btn>
          <v-btn value="lem">Mesin Lem</v-btn>
        </v-btn-toggle>
        <LoadError v-if="daysError" :text="daysError" :busy="daysLoading" @retry="days.load" />
        <LoadingState v-else-if="!daysData" />
        <DaysGrid v-else :report="daysData" />
      </template>
      <CountsTable v-if="totalsData && totalsData.counts.length > 0" :report="totalsData" class="mt-4" />
      <ExportDialog v-if="exporting" :from="period.from" :to="period.to" :today="today" @close="exporting = false" />
    </template>
  </v-container>
</template>
