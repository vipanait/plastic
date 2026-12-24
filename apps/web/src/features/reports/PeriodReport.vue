<script setup lang="ts">
import type { ReportSection } from '@plastic/contracts'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import CountsTable from './CountsTable.vue'
import DaysGrid from './DaysGrid.vue'
import { gridParts } from './periods.ts'
import TotalsView from './TotalsView.vue'

const props = defineProps<{ from: string; to: string }>()
const { d } = useI18n()
const { api } = useSession()

const totals = useLoad(() => api.reportTotals(props.from, props.to))
const tab = ref<'totals' | 'days'>('totals')
const openedTables = ref<string[]>([])
const openedCharts = ref<string[]>([])
const section = ref<ReportSection>('jenis')
const parts = computed(() => gridParts(props.from, props.to))
const month = ref('')
const part = computed(() => parts.value.find((item) => item.month === month.value) ?? parts.value.at(-1)!)
const months = computed(() => parts.value.map((item) => ({ value: item.month, title: d(new Date(`${item.month}-01T00:00:00`), { month: 'long', year: 'numeric' }) })))
const days = useLoad(() => api.reportDays(part.value.from, part.value.to, section.value))
const { data: totalsData, error: totalsError, loading: totalsLoading } = totals
const { data: daysData, error: daysError, loading: daysLoading } = days

watch(() => [props.from, props.to], () => void totals.reload(), { immediate: true })
watch(() => [part.value.from, part.value.to, tab.value, section.value], () => { if (tab.value === 'days') void days.reload() })
// Пока отчёт открыт, работники вносят данные.
whenShown(() => {
  void totals.load()
  if (tab.value === 'days') void days.load()
})
</script>

<template>
  <div>
    <v-tabs v-model="tab" color="primary" class="mb-4">
      <v-tab value="totals">{{ $t('report.totals') }}</v-tab>
      <v-tab value="days">{{ $t('report.byDays') }}</v-tab>
    </v-tabs>

    <template v-if="tab === 'totals'">
      <LoadError v-if="totalsError" :text="totalsError" :busy="totalsLoading" @retry="totals.load" />
      <LoadingState v-else-if="!totalsData" />
      <!-- Не удалось обновить: прежние числа остаются под сообщением. -->
      <TotalsView v-if="totalsData" v-model:opened="openedTables" v-model:opened-charts="openedCharts" :report="totalsData" />
    </template>
    <template v-else>
      <div class="d-flex flex-wrap align-center ga-4 mb-4">
        <v-btn-toggle v-model="section" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.section')">
          <v-btn value="jenis">Jenis Barang</v-btn>
          <v-btn value="lem">Mesin Lem</v-btn>
        </v-btn-toggle>
        <v-select
          v-if="parts.length > 1" :model-value="part.month" :items="months" :label="$t('report.month')" variant="outlined" density="comfortable" hide-details max-width="280"
          @update:model-value="month = $event"
        />
      </div>
      <LoadError v-if="daysError" :text="daysError" :busy="daysLoading" @retry="days.load" />
      <LoadingState v-else-if="!daysData" />
      <DaysGrid v-if="daysData" :report="daysData" />
    </template>
    <CountsTable v-if="totalsData && totalsData.counts.length > 0" :report="totalsData" class="mt-4" />
  </div>
</template>
