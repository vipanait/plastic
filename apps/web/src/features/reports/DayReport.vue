<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendarEdit, mdiFileChartOutline, mdiHistory, mdiScaleBalance } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { sectionKeys, sectionOf, sectionTitle } from '../../shared/sections.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayHistoryDialog from '../days/DayHistoryDialog.vue'
import DayReportRows from './DayReportRows.vue'
import ProcessingTable from './ProcessingTable.vue'
import { useReportView, viewParams } from './report-view.ts'
import StockCountDialog from './StockCountDialog.vue'

const props = defineProps<{ date: string }>()
const { t, locale } = useI18n()
const { mobile } = useDisplay()
const { api } = useSession()
const { data: report, loading, error, load, reload } = useLoad(() => api.dayReport(props.date))
onMounted(load)
watch(() => props.date, reload)
// Пока отчёт открыт, работники вносят данные.
whenShown(load)

const { view, adjust } = useReportView()
/** Если пришли от одной позиции, видна только она. */
const rows = computed(() => (report.value?.products ?? []).filter((product) => !view.value.product || product.id === view.value.product))
const sections = computed(() => sectionKeys
  .map((key) => ({ key, rows: rows.value.filter((product) => sectionOf(product) === key) }))
  .filter((section) => section.rows.length > 0))
const changedBy = computed(() => {
  const { updated_at, updated_by } = report.value ?? {}
  return updated_at && updated_by ? t('dayForm.changedBy', { name: updated_by, time: formatTime(updated_at, locale.value as Locale) }) : ''
})

const showHistory = ref(false)
/** День запоминается при открытии: в полночь отчёт перейдёт на новый, а набранное относится к прежнему. */
const correcting = ref<{ productId?: string; date: string; today: string } | null>(null)
const correct = ({ date, today }: { date: string; today: string }, productId?: string) => { correcting.value = { date, today, ...(productId && { productId }) } }
function corrected() {
  correcting.value = null
  void load()
}
</script>

<template>
  <div>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!report" />
    <!-- Не удалось обновить: прежние числа остаются под сообщением. -->
    <template v-if="report">
      <div class="d-flex flex-wrap ga-2 mb-4">
        <v-btn variant="outlined" :prepend-icon="mdiCalendarEdit" :to="{ path: `/days/${report.date}`, query: { from: 'report', ...viewParams(view) } }">{{ $t('report.openForm') }}</v-btn>
        <v-btn variant="outlined" :prepend-icon="mdiScaleBalance" @click="correct(report)">{{ $t('count.open') }}</v-btn>
        <v-btn variant="outlined" :prepend-icon="mdiHistory" @click="showHistory = true">{{ $t('history.open') }}</v-btn>
      </div>
      <p v-if="changedBy" class="mb-4">{{ changedBy }}</p>

      <v-chip v-if="view.product" closable color="primary" variant="tonal" class="mb-4" :close-label="$t('report.closeFilter')" @click:close="adjust({ product: undefined })">
        {{ rows[0] ? $t('report.item', { name: rows[0].name }) : $t('report.itemMissing') }}
      </v-chip>
      <v-empty-state v-if="sections.length === 0" :icon="mdiFileChartOutline" :title="$t(view.product ? 'report.itemMissing' : 'report.empty')" />
      <v-card v-if="report.processing.length > 0 && !view.product" flat border rounded="lg" class="mb-4" :title="`${$t('report.processing')}, kg`"><ProcessingTable :rows="report.processing" /></v-card>
      <v-card v-for="section in sections" :key="section.key" flat border rounded="lg" class="mb-4" :title="$t(sectionTitle(section.key))">
        <v-card-text :class="{ 'pa-0': !mobile }"><DayReportRows :rows="section.rows" @correct="correct(report, $event)" /></v-card-text>
      </v-card>
    </template>

    <DayHistoryDialog v-if="showHistory" v-model="showHistory" :date="date" :product-id="view.product" />
    <StockCountDialog v-if="correcting" :date="correcting.date" :today="correcting.today" :product-id="correcting.productId" @close="corrected" />
  </div>
</template>
