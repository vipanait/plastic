<script setup lang="ts">
import type { DayList, Locale } from '@plastic/contracts'
import { mdiArrowLeft, mdiFormatListBulleted, mdiHistory } from '@mdi/js'
import { dayStages } from '@plastic/domain'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { type RouteLocationRaw, useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import ConfirmDialog from '../../shared/ConfirmDialog.vue'
import { formatDay, formatDayBrief } from '../../shared/dates.ts'
import { errorKey } from '../../shared/error-key.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayHistoryDialog from './DayHistoryDialog.vue'
import StageList from './StageList.vue'
import { closedCount, noStages } from './stages.ts'

const props = defineProps<{ date: string; /** Откуда день открыли. */ back: RouteLocationRaw }>()
const { locale } = useI18n()
const router = useRouter()
const route = useRoute()
const { mobile } = useDisplay()
const { api } = useSession()
const notice = useNotice()

const list = ref<DayList | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
async function load() {
  loading.value = true
  try {
    list.value = await api.listDays({ from: props.date, to: props.date })
    error.value = null
  } catch (cause) {
    error.value = errorKey(cause)
  } finally {
    loading.value = false
  }
}
onMounted(load)
// Пока вкладка была скрыта, этап мог закончить другой человек.
whenShown(load)

const stages = computed(() => list.value?.days[0]?.stages ?? noStages)
const closed = computed(() => closedCount(stages.value))
/** Чисел в дне нет. Часть этапов могла остаться без отметки, если связь оборвалась посередине. */
const toMark = computed(() => (dayStages.every((stage) => ['empty', 'none'].includes(stages.value[stage].status)) ? dayStages.filter((stage) => stages.value[stage].status === 'empty') : []))

const history = ref(false)
const asking = ref(false)
const busy = ref(false)
async function markDayOff() {
  busy.value = true
  try {
    for (const stage of toMark.value) await api.markStage(props.date, stage, 'none')
    asking.value = false
  } catch (cause) {
    asking.value = false
    notice.fail(cause)
  } finally {
    busy.value = false
    await load()
  }
}
</script>

<template>
  <v-container max-width="720">
    <div class="d-flex align-center ga-2 mb-4">
      <v-btn :icon="mdiArrowLeft" variant="text" :aria-label="$t('nav.back')" @click="router.push(back)" />
      <div class="flex-grow-1">
        <h1 class="text-title-large">{{ mobile ? formatDayBrief(date, locale as Locale, list?.today ?? date) : formatDay(date, locale as Locale) }}</h1>
        <v-chip v-if="list && date !== list.today" color="warning" size="small">{{ $t('dayForm.notToday') }}</v-chip>
      </div>
      <v-btn v-if="list" variant="text" color="primary" min-height="48" :prepend-icon="mdiHistory" @click="history = true">{{ $t('history.open') }}</v-btn>
    </div>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!list" />
    <template v-if="list">
      <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
        <h2 class="text-title-large">{{ $t('stages.title') }}</h2>
        <span class="text-body-medium text-medium-emphasis" role="status">{{ $t('stages.ready', { n: closed, total: dayStages.length }) }}</span>
      </div>
      <StageList :date="date" :stages="stages" />
      <div class="d-flex flex-wrap ga-2 mt-4">
        <v-btn variant="text" color="primary" min-height="48" :prepend-icon="mdiFormatListBulleted" :to="{ path: `/days/${date}/all`, query: route.query }">{{ $t('stages.all') }}</v-btn>
        <v-btn v-if="toMark.length > 0" variant="text" color="primary" min-height="48" @click="asking = true">{{ $t('stages.dayOff') }}</v-btn>
      </div>
    </template>
  </v-container>
  <DayHistoryDialog v-if="history" v-model="history" :date="date" />
  <ConfirmDialog v-model="asking" :title="$t('stages.dayOffTitle')" :text="$t('stages.dayOffText')" :action="$t('stages.none')" color="primary" :busy="busy" @confirm="markDayOff" />
</template>
