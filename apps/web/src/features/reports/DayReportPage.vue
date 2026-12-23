<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { addDays } from '@plastic/domain'
import { mdiCalendar, mdiCalendarEdit, mdiChevronLeft, mdiChevronRight, mdiDownload, mdiFileChartOutline, mdiHistory, mdiScaleBalance } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { formatDay, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { sectionKeys, sectionOf, sectionTitle } from '../../shared/sections.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayHistoryDialog from '../days/DayHistoryDialog.vue'
import DayPickerDialog from '../days/DayPickerDialog.vue'
import DayReportRows from './DayReportRows.vue'
import ExportDialog from './ExportDialog.vue'
import ProcessingTable from './ProcessingTable.vue'
import StockCountDialog from './StockCountDialog.vue'

/** Без даты — сегодня. */
const props = defineProps<{ date?: string | undefined }>()
const { t, locale } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api } = useSession()
const { data: report, loading, error, load, reload } = useLoad(() => api.dayReport(props.date))
onMounted(load)
watch(() => props.date, reload)
// Пока отчёт открыт, работники вносят данные.
whenShown(load)

const sections = computed(() => sectionKeys
  .map((key) => ({ key, rows: (report.value?.products ?? []).filter((product) => sectionOf(product) === key) }))
  .filter((section) => section.rows.length > 0))
const changedBy = computed(() => {
  const { updated_at, updated_by } = report.value ?? {}
  if (!updated_at) return ''
  return updated_by ? t('dayForm.changedBy', { name: updated_by, time: formatTime(updated_at, locale.value as Locale) }) : t('days.imported')
})

const go = (date: string) => router.push({ path: '/reports/day', query: { date } })
const picking = ref(false)
function pick(date: string) {
  picking.value = false
  void go(date)
}
const showHistory = ref(false)
const exporting = ref(false)
const correcting = ref<{ productId?: string } | null>(null)
function corrected() {
  correcting.value = null
  void load()
}
</script>

<template>
  <v-container>
    <h1 v-if="!mobile" class="text-headline-medium mb-4">{{ $t('nav.dayReport') }}</h1>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!report" />
    <template v-else>
      <div class="d-flex align-center mb-2">
        <v-btn :icon="mdiChevronLeft" variant="text" :aria-label="$t('report.previousDay')" @click="go(addDays(report.date, -1))" />
        <v-btn variant="text" size="large" class="px-2" :prepend-icon="mdiCalendar" @click="picking = true">{{ formatDay(report.date, locale as Locale) }}</v-btn>
        <v-btn :icon="mdiChevronRight" variant="text" :disabled="report.date >= report.today" :aria-label="$t('report.nextDay')" @click="go(addDays(report.date, 1))" />
      </div>
      <div class="d-flex flex-wrap ga-2 mb-4">
        <v-btn color="primary" variant="flat" :prepend-icon="mdiCalendarEdit" :to="`/days/${report.date}?from=report`">{{ $t('report.openForm') }}</v-btn>
        <v-btn variant="outlined" :prepend-icon="mdiScaleBalance" @click="correcting = {}">{{ $t('count.open') }}</v-btn>
        <v-btn variant="outlined" :prepend-icon="mdiHistory" @click="showHistory = true">{{ $t('history.open') }}</v-btn>
        <v-btn variant="outlined" :prepend-icon="mdiDownload" @click="exporting = true">{{ $t('export.open') }}</v-btn>
      </div>
      <p v-if="changedBy" class="mb-4">{{ changedBy }}</p>

      <v-empty-state v-if="sections.length === 0" :icon="mdiFileChartOutline" :title="$t('report.empty')" />
      <v-card v-if="report.processing.length > 0" variant="outlined" class="mb-4" :title="$t('report.processing')"><ProcessingTable :rows="report.processing" /></v-card>
      <v-card v-for="section in sections" :key="section.key" variant="outlined" class="mb-4" :title="$t(sectionTitle(section.key))">
        <v-card-text :class="{ 'pa-0': !mobile }"><DayReportRows :rows="section.rows" @correct="correcting = { productId: $event }" /></v-card-text>
      </v-card>

      <DayPickerDialog v-if="picking" v-model="picking" :today="report.today" :first-open="null" @pick="pick" />
      <DayHistoryDialog v-if="showHistory" v-model="showHistory" :date="report.date" />
      <ExportDialog v-if="exporting" :from="report.date" :to="report.date" :today="report.today" @close="exporting = false" />
      <StockCountDialog
        v-if="correcting" :date="report.date" :today="report.today" :product-id="correcting.productId" @close="correcting = null" @saved="corrected"
      />
    </template>
  </v-container>
</template>
