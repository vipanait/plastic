<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiArrowLeft, mdiHistory, mdiMagnify } from '@mdi/js'
import { type ComponentPublicInstance, computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { useDisplay, useLayout } from 'vuetify'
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
import { placeId, type SaveResult, type Target, useDay } from './use-day.ts'

const props = defineProps<{ date: string; /** Форму открыли из отчёта за день. */ fromReport?: boolean }>()
const { locale } = useI18n()
const router = useRouter()
const { mobile, height } = useDisplay()
const { api, askBeforeLeave } = useSession()
const notice = useNotice()
const form = useDay(api, props.date, useQuantity())
const { day, rows, sections, changed, dirty, loading, busy, error, query, onlyFilled, issues, conflicts, sizesL, mistakes, hiddenByFilter } = form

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
/** На телефоне поиск остаётся на виду. Если экран низкий, например повёрнут, место нужнее самой форме. */
const stickySearch = ref(false)
const searching = ref(false)
/** Клавиатура телефона тоже делает экран ниже, но поиск, в котором набирают, должен оставаться на месте. */
watchEffect(() => { if (!searching.value) stickySearch.value = mobile.value && height.value >= 480 })
const { mainRect } = useLayout()
const page = document.documentElement
/** Края экрана закрыты панелями: браузер не оставит под ними поле, на которое перешли с клавиатуры. */
watchEffect(() => { page.style.scrollPaddingBlock = `${mainRect.value.top}px ${mainRect.value.bottom}px` })
onBeforeUnmount(() => { page.style.scrollPaddingBlock = '' })
/** Закреплённый поиск доступен и в середине списка, а результаты начинаются с его начала. */
const list = ref<ComponentPublicInstance | null>(null)
watch(() => query.value.trim(), () => {
  const start = list.value?.$el as HTMLElement | undefined
  if (start && start.getBoundingClientRect().top < mainRect.value.top + (stickySearch.value ? 64 : 0)) start.scrollIntoView({ block: 'start' })
}, { flush: 'post' })

const details = ref<Target | null>(null)
const detailsRow = computed(() => rows.value.find((row) => row.product.id === details.value?.id))
const panels = ref<ComponentPublicInstance | null>(null)
const lists = ref<InstanceType<typeof DaySection>[]>([])
const frame = () => new Promise(requestAnimationFrame)
/** Ждёт, пока разделы раскроются и закроются: до этого строки ещё едут. */
async function settled() {
  await nextTick()
  // Переход Vue начинается через кадр после изменения страницы.
  await frame()
  await frame()
  const moving = (panels.value?.$el as HTMLElement | undefined)?.getAnimations({ subtree: true }) ?? []
  await Promise.allSettled(moving.filter((animation) => animation instanceof CSSTransition).map((animation) => animation.finished))
}
/** Новое действие человека важнее перехода: он мог уже набирать в другом поле. */
let jump: AbortController | undefined
const stopJump = () => jump?.abort()
onBeforeUnmount(stopJump)
/** Приводит к строке и один раз ставит фокус в нужное поле. */
async function goTo({ id, field }: Target) {
  stopJump()
  const { signal } = jump = new AbortController()
  for (const type of ['pointerdown', 'keydown', 'focusin']) window.addEventListener(type, stopJump, { capture: true, signal })
  const key = form.reveal(id)
  if (!key) return
  if (!filtered.value && !opened.value.includes(key)) opened.value = [...opened.value, key]
  await nextTick()
  for (const section of lists.value) section.reveal(id)
  await settled()
  if (signal.aborted) return
  stopJump()
  const inList = field === 'in' || field === 'out'
  const place = document.getElementById(placeId(id, inList ? field : 'details'))
  if (!place) return
  // Поиск сверху и панель снизу закрывают края экрана, поэтому строка нужна посередине.
  place.closest(inList ? '.v-input' : 'tr, .v-list-item')?.scrollIntoView({ block: 'center' })
  if (inList || !field || field === 'parts') place.focus({ preventScroll: true })
  else details.value = { id, field }
}

const asking = ref<'confirm' | 'shortage' | null>(null)
async function save(send: () => Promise<SaveResult>) {
  // Кнопка с загрузкой не ловит мышь, но ловит Enter.
  if (busy.value) return
  try {
    const result = await send()
    asking.value = result === 'confirm' || result === 'shortage' ? result : null
    if (result === 'saved') notice.show('toast.daySaved')
    if (result === 'invalid') {
      notice.show('dayForm.toCheck', { n: String(mistakes.value.length) })
      await goTo(mistakes.value[0]!)
    }
  } catch (cause) {
    asking.value = null
    if (cause instanceof ApiError && cause.code === 'PRODUCT_HIDDEN') {
      const hidden = new Set(cause.items.map((item) => item.product_id))
      notice.show('dayForm.hiddenItem', { names: rows.value.filter((row) => hidden.has(row.product.id)).map((row) => row.product.name).join(', ') })
    } else notice.fail(cause)
  }
}

const searchField = ref<ComponentPublicInstance | null>(null)
const filterSwitch = ref<ComponentPublicInstance | null>(null)
/** Кнопка пустого состояния исчезает вместе с ним, поэтому фокус переходит к тому, что она изменила. */
const focusIn = (part: ComponentPublicInstance | null) => (part?.$el as HTMLElement | undefined)?.querySelector('input')?.focus()
function showEverything() {
  onlyFilled.value = false
  focusIn(filterSwitch.value)
}
function clearSearch() {
  query.value = ''
  focusIn(searchField.value)
}

const saveButton = ref<ComponentPublicInstance | null>(null)
async function closeQuestion() {
  asking.value = null
  await nextTick()
  saveButton.value?.$el.focus({ preventScroll: true })
}
/** «Исправить» в вопросе сервера: ведёт к первой позиции из списка. */
async function fix() {
  asking.value = null
  const [issue] = issues.value
  if (issue) await goTo({ id: issue.product_id, field: issue.column })
}

/** Окно закрыли — фокус снова на кнопке, которая его открыла. */
async function backToRow(id: string) {
  await nextTick()
  document.getElementById(placeId(id, 'details'))?.focus({ preventScroll: true })
}
function closeDetails() {
  const id = details.value?.id
  details.value = null
  if (id) void backToRow(id)
}
const history = ref<{ productId?: string } | null>(null)
function openItemHistory() {
  history.value = { productId: details.value!.id }
  details.value = null
}
function closeHistory() {
  const id = history.value?.productId
  history.value = null
  if (id) void backToRow(id)
}

const leaving = ref<{ expired: boolean; answer: (go: boolean) => void } | null>(null)
function answer(go: boolean) {
  leaving.value?.answer(go)
  leaving.value = null
}
function mayLeave(reason?: LeaveReason): Promise<boolean> {
  stopJump()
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
      <v-btn v-if="day" variant="text" color="primary" min-height="48" :prepend-icon="mdiHistory" @click="history = {}">{{ $t('history.open') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="form.load" />
    <LoadingState v-else-if="!day" />
    <template v-else>
      <p v-if="day.updated_at && day.updated_by" class="text-body-medium text-medium-emphasis" :class="mobile ? 'mb-2' : 'mb-4'">
        {{ $t('dayForm.changedBy', { name: day.updated_by, time: formatTime(day.updated_at, locale as Locale) }) }}
      </p>
      <v-row density="comfortable" class="mb-2">
        <!-- Список стоит в этой же сетке: закреплённый поиск держится, пока на экране его сетка. -->
        <v-col cols="12" :md="mobile ? 12 : 8" :class="{ 'py-2': mobile, 'position-sticky bg-background': stickySearch }" :style="stickySearch ? { top: 'var(--v-layout-top)', zIndex: 2 } : {}">
          <v-text-field
            ref="searchField" v-model="query" type="text" :placeholder="$t('dayForm.searchPlaceholder')" :aria-label="$t('products.search')" :prepend-inner-icon="mdiMagnify"
            variant="outlined" density="comfortable" hide-details clearable @click:clear="query = ''" @focus="searching = true" @blur="searching = false"
          />
        </v-col>
        <v-col cols="12" :md="mobile ? 12 : 4" :class="{ 'under-search': stickySearch }"><v-switch ref="filterSwitch" v-model="onlyFilled" :label="$t('dayForm.onlyFilled')" color="primary" :density="mobile ? 'compact' : 'default'" hide-details /></v-col>
        <v-col ref="list" cols="12" :class="{ 'under-search': stickySearch }">
          <v-empty-state v-if="hiddenByFilter" :icon="mdiMagnify" :title="$t(query.trim() ? 'dayForm.nothingFilledFound' : 'dayForm.nothingFilled')">
            <template #actions><v-btn variant="tonal" color="primary" @click="showEverything">{{ $t('dayForm.showEverything') }}</v-btn></template>
          </v-empty-state>
          <v-empty-state v-else-if="sections.length === 0" :icon="mdiMagnify" :title="$t('dayForm.nothing')" :text="$t('dayForm.askAdmin')">
            <template v-if="query.trim()" #actions><v-btn variant="tonal" color="primary" @click="clearSearch">{{ $t('dayForm.clearSearch') }}</v-btn></template>
          </v-empty-state>
          <v-expansion-panels v-else ref="panels" :model-value="shownPanels" :readonly="filtered" multiple @update:model-value="opened = $event as SectionKey[]">
            <v-expansion-panel v-for="section in sections" :key="section.key" :value="section.key">
              <v-expansion-panel-title>
                <span class="text-title-medium">{{ $t(sectionTitle(section.key)) }}</span>
                <!-- Метка одна: вторая перенесла бы заголовок и сдвинула поле во время ввода. -->
                <v-chip v-if="section.wrong > 0" size="small" color="error" class="ml-3">{{ $t('dayForm.wrong', { n: section.wrong }) }}</v-chip>
                <v-chip v-else-if="section.filled > 0" size="small" class="ml-3">{{ $t('dayForm.filled', { n: section.filled }) }}</v-chip>
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <DaySection
                  ref="lists" :section="section" :sizes-l="sizesL" :busy="busy" :searching="filtered" @edit="form.edit" @details="details = { id: $event }"
                />
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
          <p v-if="sections.length > 0" class="mt-4">{{ $t('dayForm.askAdmin') }}</p>
        </v-col>
      </v-row>
    </template>
  </v-container>

  <v-footer v-if="day" app border="t" class="px-0">
    <!-- На широком экране кнопка стоит под формой, а не у края окна. -->
    <v-container class="d-flex align-center ga-4 py-0">
      <span class="flex-grow-1">{{ dirty ? $t('dayForm.changes', { n: changed.length }) : '' }}</span>
      <v-btn ref="saveButton" color="primary" variant="flat" size="large" min-height="48" :disabled="!dirty" :loading="busy" @click="save(form.save)">{{ $t('common.save') }}</v-btn>
    </v-container>
  </v-footer>

  <EntryDetailsDialog
    v-if="detailsRow" :model-value="true" :row="detailsRow" :busy="busy" :go-to="details?.field" @update:model-value="closeDetails"
    @edit="form.edit(detailsRow.product.id, $event)" @history="openItemHistory"
  />
  <ConfirmDayDialog
    :model-value="asking !== null" :issues="issues" :rows="rows" :can-confirm="asking === 'confirm'" :busy="busy"
    @update:model-value="closeQuestion" @confirm="save(form.confirm)" @fix="fix"
  />
  <ConflictDialog v-if="conflicts.length > 0" :conflicts="conflicts" :busy="busy" @resolve="(choices) => save(() => form.resolve(choices))" />
  <DayHistoryDialog v-if="history" :model-value="true" :date="date" :product-id="history.productId" @update:model-value="closeHistory" />
  <ConfirmDialog
    :model-value="leaving !== null" :title="$t(leaving?.expired ? 'leave.expiredTitle' : 'leave.title')"
    :text="$t(leaving?.expired ? 'leave.expiredText' : 'leave.text')" :action="$t('leave.confirm')" color="error" :busy="false"
    @update:model-value="answer(false)" @confirm="answer(true)"
  />
</template>

<style scoped>
/* Закреплённый поиск вместе с отступами занимает 64px. С этим запасом браузер не оставит под ним поле, на которое перешли с клавиатуры. */
.under-search,
.under-search :deep(:is(input, button)) {
  scroll-margin-top: 64px;
}
</style>
