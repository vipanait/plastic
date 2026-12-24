<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiArrowLeft, mdiHistory, mdiMagnify } from '@mdi/js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { ApiError } from '../../shared/api-client.ts'
import ConfirmDialog from '../../shared/ConfirmDialog.vue'
import { formatDay, formatDayBrief, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { useQuantity } from '../../shared/numbers.ts'
import { type SectionKey, sectionKeys, sectionTitle } from '../../shared/sections.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { type LeaveReason, useSession } from '../auth/session.ts'
import ConfirmDayDialog from './ConfirmDayDialog.vue'
import ConflictDialog from './ConflictDialog.vue'
import DayHistoryDialog from './DayHistoryDialog.vue'
import DaySection from './DaySection.vue'
import EntryDetailsDialog from './EntryDetailsDialog.vue'
import { type SaveResult, useDay } from './use-day.ts'

const props = defineProps<{ date: string; /** Форму открыли из отчёта за день. */ fromReport?: boolean }>()
const { locale } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api, askBeforeLeave } = useSession()
const notice = useNotice()
const form = useDay(api, props.date, useQuantity())
const { day, rows, sections, changed, dirty, loading, busy, error, query, onlyFilled, issues, conflicts, sizesL } = form

/** На телефоне сначала открыт первый раздел и те, где уже есть числа. */
const opened = ref<SectionKey[]>([...sectionKeys])
onMounted(form.load)
watch(day, () => {
  if (mobile.value) opened.value = sections.value.filter((section, index) => index === 0 || section.filled > 0).map((section) => section.key)
}, { once: true })

/** Форма могла простоять открытой всю ночь, поэтому «сегодня» узнаём заново. */
const today = ref(props.date)
watch(day, (loaded) => { if (loaded) today.value = loaded.today })
whenShown(async () => {
  // Без ответа остаётся прежняя отметка: полная дата всё равно в заголовке.
  today.value = await api.listDays().then((list) => list.today, () => today.value)
})
const filtered = computed(() => query.value.trim() !== '' || onlyFilled.value)
const shownPanels = computed(() => (filtered.value ? sections.value.map((section) => section.key) : opened.value))

const asking = ref<'confirm' | 'shortage' | null>(null)
async function save(send: () => Promise<SaveResult>) {
  // Кнопка с загрузкой не ловит мышь, но ловит Enter.
  if (busy.value) return
  try {
    const result = await send()
    asking.value = result === 'confirm' || result === 'shortage' ? result : null
    if (result === 'saved') notice.show('toast.daySaved')
    if (result === 'invalid') {
      // Неверное число могло быть скрыто поиском.
      query.value = ''
      onlyFilled.value = true
      notice.show('error.VALIDATION_FAILED')
    }
  } catch (cause) {
    asking.value = null
    if (cause instanceof ApiError && cause.code === 'PRODUCT_HIDDEN') {
      const hidden = new Set(cause.items.map((item) => item.product_id))
      notice.show('dayForm.hiddenItem', { names: rows.value.filter((row) => hidden.has(row.product.id)).map((row) => row.product.name).join(', ') })
    } else notice.fail(cause)
  }
}

const detailsId = ref<string | null>(null)
const details = computed(() => rows.value.find((row) => row.product.id === detailsId.value))
const history = ref<{ productId?: string } | null>(null)
function openItemHistory() {
  history.value = { productId: detailsId.value! }
  detailsId.value = null
}

const leaving = ref<{ expired: boolean; answer: (go: boolean) => void } | null>(null)
function answer(go: boolean) {
  leaving.value?.answer(go)
  leaving.value = null
}
function mayLeave(reason?: LeaveReason): Promise<boolean> {
  answer(false)
  if (!dirty.value) return Promise.resolve(true)
  return new Promise((resolve) => { leaving.value = { expired: reason === 'expired', answer: resolve } })
}
onBeforeRouteLeave(() => mayLeave())
onBeforeRouteUpdate(() => mayLeave())
onBeforeUnmount(askBeforeLeave(mayLeave))
const warnOnClose = (event: BeforeUnloadEvent) => { if (dirty.value) event.preventDefault() }
window.addEventListener('beforeunload', warnOnClose)
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnOnClose))
</script>

<template>
  <v-container>
    <div class="d-flex align-center ga-2 mb-2">
      <v-btn :icon="mdiArrowLeft" variant="text" :aria-label="$t('nav.back')" @click="router.push(fromReport ? `/reports?date=${date}` : '/days')" />
      <div class="flex-grow-1">
        <h1 class="text-title-large">{{ mobile ? formatDayBrief(date, locale as Locale, today) : formatDay(date, locale as Locale) }}</h1>
        <v-chip v-if="date !== today" color="warning" size="small">{{ $t('dayForm.notToday') }}</v-chip>
      </div>
      <v-btn v-if="day" variant="text" color="primary" :prepend-icon="mdiHistory" @click="history = {}">{{ $t('history.open') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="form.load" />
    <LoadingState v-else-if="!day" />
    <template v-else>
      <p v-if="day.updated_at && day.updated_by" class="text-body-medium text-medium-emphasis" :class="mobile ? 'mb-2' : 'mb-4'">
        {{ $t('dayForm.changedBy', { name: day.updated_by, time: formatTime(day.updated_at, locale as Locale) }) }}
      </p>
      <v-row density="comfortable" class="mb-2">
        <v-col cols="12" md="8">
          <v-text-field
            v-model="query" type="text" :placeholder="$t('dayForm.searchPlaceholder')" :aria-label="$t('products.search')" :prepend-inner-icon="mdiMagnify"
            variant="outlined" density="comfortable" hide-details clearable @click:clear="query = ''"
          />
        </v-col>
        <v-col cols="12" md="4"><v-switch v-model="onlyFilled" :label="$t('dayForm.onlyFilled')" color="primary" :density="mobile ? 'compact' : 'default'" hide-details /></v-col>
      </v-row>

      <v-empty-state v-if="sections.length === 0" :icon="mdiMagnify" :title="$t('dayForm.nothing')" :text="$t('dayForm.askAdmin')" />
      <v-expansion-panels v-else :model-value="shownPanels" multiple variant="accordion" @update:model-value="opened = $event as SectionKey[]">
        <v-expansion-panel v-for="section in sections" :key="section.key" :value="section.key">
          <v-expansion-panel-title>
            <span class="text-title-medium">{{ $t(sectionTitle(section.key)) }}</span>
            <v-chip v-if="section.filled > 0" size="small" class="ml-3">{{ $t('dayForm.filled', { n: section.filled }) }}</v-chip>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <DaySection
              :section="section" :sizes-l="sizesL" :busy="busy" :searching="filtered" @edit="form.edit" @details="detailsId = $event"
            />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
      <p v-if="sections.length > 0" class="mt-4">{{ $t('dayForm.askAdmin') }}</p>
    </template>
  </v-container>

  <v-footer v-if="day" app border="t" class="ga-4">
    <span class="flex-grow-1">{{ dirty ? $t('dayForm.changes', { n: changed.length }) : '' }}</span>
    <v-btn color="primary" variant="flat" size="large" :disabled="!dirty" :loading="busy" @click="save(form.save)">{{ $t('common.save') }}</v-btn>
  </v-footer>

  <EntryDetailsDialog
    v-if="details" :model-value="true" :row="details" :busy="busy" @update:model-value="detailsId = null"
    @edit="form.edit(details.product.id, $event)" @history="openItemHistory"
  />
  <ConfirmDayDialog
    :model-value="asking !== null" :issues="issues" :rows="rows" :can-confirm="asking === 'confirm'" :busy="busy"
    @update:model-value="asking = null" @confirm="save(form.confirm)"
  />
  <ConflictDialog v-if="conflicts.length > 0" :conflicts="conflicts" :busy="busy" @resolve="(choices) => save(() => form.resolve(choices))" />
  <DayHistoryDialog v-if="history" :model-value="true" :date="date" :product-id="history.productId" @update:model-value="history = null" />
  <ConfirmDialog
    :model-value="leaving !== null" :title="$t(leaving?.expired ? 'leave.expiredTitle' : 'leave.title')"
    :text="$t(leaving?.expired ? 'leave.expiredText' : 'leave.text')" :action="$t('leave.confirm')" color="error" :busy="false"
    @update:model-value="answer(false)" @confirm="answer(true)"
  />
</template>
