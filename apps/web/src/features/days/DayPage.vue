<script setup lang="ts">
import type { DayStage, Locale, StageMark } from '@plastic/contracts'
import { mdiArrowLeft, mdiHistory, mdiMagnify } from '@mdi/js'
import { isClosed } from '@plastic/domain'
import { type ComponentPublicInstance, computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, onBeforeRouteUpdate, type RouteLocationRaw, useRoute, useRouter } from 'vue-router'
import { useDisplay, useLayout } from 'vuetify'
import { ApiError } from '../../shared/api-client.ts'
import ConfirmDialog from '../../shared/ConfirmDialog.vue'
import { formatDay, formatDayBrief, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { useQuantity } from '../../shared/numbers.ts'
import { sectionKeys, sectionTitle } from '../../shared/sections.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { type LeaveReason, useSession } from '../auth/session.ts'
import ConfirmDayDialog from './ConfirmDayDialog.vue'
import ConflictDialog from './ConflictDialog.vue'
import DayHistoryDialog from './DayHistoryDialog.vue'
import DaySection from './DaySection.vue'
import EntryDetailsDialog from './EntryDetailsDialog.vue'
import InkFields from './InkFields.vue'
import { nextStage } from './stages.ts'
import StageChip from './StageChip.vue'
import StageList from './StageList.vue'
import { isInk, placeId, type SaveResult, type SectionName, type Target, useDay } from './use-day.ts'

const props = defineProps<{ date: string; /** Этап дня, null — все позиции. */ stage: DayStage | null; /** Откуда форму открыли. */ back: RouteLocationRaw }>()
const { locale, t } = useI18n()
const router = useRouter()
const route = useRoute()
const { mobile, height, lgAndUp } = useDisplay()
const { api, askBeforeLeave } = useSession()
const notice = useNotice()
const form = useDay(api, props.date, useQuantity(), props.stage)
const { day, rows, sections, shownInks, nothingFound, changes, dirty, loading, busy, error, query, onlyFilled, issues, conflicts, sizesL, mistakes, hiddenByFilter } = form

/** На телефоне сначала открыт первый раздел и те, где уже есть числа. */
const opened = ref<SectionName[]>(['printing', ...sectionKeys])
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

/** Enter ведёт к следующему числу, как в Excel, Shift+Enter — к прежнему. Tab по-прежнему проходит и кнопки. */
function nextField(event: KeyboardEvent) {
  const fields = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLInputElement>('input[inputmode=decimal]:not(:disabled)')]
    // Свёрнутый раздел остаётся на странице, но его полей не видно.
    .filter((field) => field.closest<HTMLElement>('.v-expansion-panel-text')?.style.display !== 'none')
  const place = fields.indexOf(event.target as HTMLInputElement)
  if (place < 0 || event.isComposing) return
  event.preventDefault()
  fields[place + (event.shiftKey ? -1 : 1)]?.focus()
}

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
  if (isInk(id)) {
    // Поиск мог спрятать это поле. Фильтр не мешает: число с ошибкой он показывает.
    if (!shownInks.value.some((ink) => ink.field === id)) query.value = ''
    await nextTick()
    stopJump()
    const place = document.getElementById(placeId(id, 'out'))
    place?.closest('.v-input')?.scrollIntoView({ block: 'center' })
    place?.focus({ preventScroll: true })
    return
  }
  const key = form.reveal(id)
  if (!key) return
  if (!filtered.value && !opened.value.includes(key)) opened.value = [...opened.value, key]
  await nextTick()
  for (const section of lists.value) section.reveal(id)
  await settled()
  if (signal.aborted) return
  stopJump()
  // У рулона в печати поле одно, а «Подробнее» нет.
  const listField = key === 'printing' ? 'outOther' : field === 'in' || field === 'out' ? field : undefined
  const inList = listField !== undefined
  const place = document.getElementById(placeId(id, listField ?? 'details'))
  if (!place) return
  // Поиск сверху и панель снизу закрывают края экрана, поэтому строка нужна посередине.
  place.closest(inList ? '.v-input' : 'tr, .v-list-item')?.scrollIntoView({ block: 'center' })
  if (inList || !field || field === 'parts') place.focus({ preventScroll: true })
  else details.value = { id, field }
}

/** Что стоит в этапе по последним данным сервера. */
const progress = computed(() => (props.stage && day.value ? day.value.stages[props.stage] : null))
const marked = computed(() => progress.value !== null && isClosed(progress.value.status))
const next = computed(() => (props.stage && day.value ? nextStage(day.value.stages, props.stage) : null))
/** Размеры ещё не внесены, поэтому автоматический приход PP PACK нулевой. */
const packWaits = computed(() => props.stage === 'raw' && sizesL.value === '0' && !isClosed(day.value!.stages.lem.status) && rows.value.some((row) => row.product.is_pp_pack && row.draft.inIsAuto))
/** В этапе Mesin Lem отходы — только BS этой машины. */
const titleOf = (key: SectionName) => (key === 'printing' ? 'stages.printing' : props.stage === 'lem' && key === 'pp_waste' ? 'stages.lemWaste' : sectionTitle(key))
const hints: Partial<Record<SectionName, string>> = { printing: 'stages.printingHint', roll: 'stages.rollHint', pp_waste: 'dayForm.ppWaste' }
const hintOf = (key: SectionName) => { const hint = props.stage === 'sablon' && key === 'pp_waste' ? undefined : hints[key]; return hint && t(hint) }
/** На телефоне две кнопки делят строку поровну: панель не меняет высоту, а кнопки не переезжают. */
const stageButton = computed(() => (mobile.value ? { minHeight: 48, class: 'flex-1-1-0 px-1 text-wrap' } : { minHeight: 48, size: 'large' }))
/** После сохранения отметить этап законченным. Сервер мог задать вопрос, поэтому помним до ответа на него. */
let finishing = false
async function finish() {
  if (busy.value) return
  finishing = true
  await save(form.save)
}
async function mark(value: StageMark | null) {
  if (busy.value) return
  try {
    await form.mark(value)
    notice.show(value === null ? 'toast.stageUnmarked' : value === 'none' ? 'toast.stageNone' : 'toast.stageMarked')
  } catch (cause) {
    notice.fail(cause)
  }
}
const askingNone = ref(false)
async function markNone() {
  await mark('none')
  askingNone.value = false
}
/** Кнопка, открывшая вопрос, могла исчезнуть: дальше с клавиатуры идут с той, что на её месте. */
const stageButtons = ref<HTMLElement | null>(null)
watch(askingNone, async (open) => {
  if (open) return
  await nextTick()
  stageButtons.value?.querySelector<HTMLElement>('.v-btn:last-of-type')?.focus({ preventScroll: true })
})
const goNext = () => router.push(next.value ? { path: `/days/${props.date}/${next.value}`, query: route.query } : '/days')

const asking = ref<'confirm' | 'shortage' | null>(null)
async function save(send: () => Promise<SaveResult>) {
  // Кнопка с загрузкой не ловит мышь, но ловит Enter.
  if (busy.value) return
  try {
    const result = await send()
    asking.value = result === 'confirm' || result === 'shortage' ? result : null
    if (result === 'saved') {
      notice.show('toast.daySaved')
      if (finishing) {
        finishing = false
        await mark('done')
      }
    }
    if (result === 'taken') {
      finishing = false
      notice.show('stages.printRejected', { names: form.taken.value.join(', ') })
    }
    if (result === 'invalid') {
      finishing = false
      notice.show('dayForm.toCheck', { n: String(mistakes.value.length) })
      await goTo(mistakes.value[0]!)
    }
  } catch (cause) {
    finishing = false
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
async function focusSave() {
  await nextTick()
  saveButton.value?.$el.focus({ preventScroll: true })
}
async function closeQuestion() {
  finishing = false
  asking.value = null
  await focusSave()
}
/** «Исправить» в вопросе сервера: ведёт к первой позиции из списка. */
async function fix() {
  finishing = false
  asking.value = null
  const [issue] = issues.value
  const id = issue && form.inStage(issue.product_id)
  // У другой позиции этого этапа колонка своя, поэтому ведём просто к строке.
  if (id) await goTo(id === issue.product_id ? { id, field: issue.column } : { id })
  else await focusSave()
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
      <v-btn :icon="mdiArrowLeft" variant="text" :aria-label="$t('nav.back')" @click="router.push(back)" />
      <div class="flex-grow-1">
        <h1 class="text-title-large">{{ mobile ? formatDayBrief(date, locale as Locale, today) : formatDay(date, locale as Locale) }}</h1>
        <div class="d-flex flex-wrap align-center ga-2">
          <span v-if="stage" class="text-title-medium">{{ $t(mobile ? `stageShort.${stage}` : `stage.${stage}`) }}</span>
          <StageChip v-if="progress" :status="progress.status" />
          <v-chip v-if="date !== today" color="warning" size="small">{{ $t('dayForm.notToday') }}</v-chip>
        </div>
      </div>
      <v-btn v-if="day" variant="text" color="primary" min-height="48" :prepend-icon="mdiHistory" @click="history = {}">{{ $t('history.open') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="form.load" />
    <LoadingState v-else-if="!day" />
    <template v-else>
      <p v-if="day.updated_at && day.updated_by" class="text-body-medium text-medium-emphasis" :class="mobile ? 'mb-2' : 'mb-4'">
        {{ $t('dayForm.changedBy', { name: day.updated_by, time: formatTime(day.updated_at, locale as Locale) }) }}
      </p>
      <v-row>
      <v-col v-if="stage && lgAndUp" cols="3"><StageList :date="date" :stages="day.stages" narrow /></v-col>
      <v-col cols="12" :lg="stage ? 9 : 12">
      <v-alert v-if="packWaits" icon="$info" variant="tonal" density="compact" class="mb-4" :text="$t('stages.packWaits')" />
      <v-row density="comfortable" class="mb-2">
        <!-- Список стоит в этой же сетке: закреплённый поиск держится, пока на экране его сетка. -->
        <v-col cols="12" :md="mobile ? 12 : 8" :class="{ 'py-2': mobile, 'position-sticky bg-background': stickySearch }" :style="stickySearch ? { top: 'var(--v-layout-top)', zIndex: 2 } : {}">
          <v-text-field
            ref="searchField" v-model="query" type="text" :placeholder="$t('dayForm.searchPlaceholder')" :aria-label="$t('products.search')" :prepend-inner-icon="mdiMagnify"
            variant="outlined" density="comfortable" hide-details clearable @click:clear="query = ''" @focus="searching = true" @blur="searching = false"
          />
        </v-col>
        <v-col cols="12" :md="mobile ? 12 : 4" :class="{ 'under-search': stickySearch }"><v-switch ref="filterSwitch" v-model="onlyFilled" :label="$t('dayForm.onlyFilled')" color="primary" :density="mobile ? 'compact' : 'default'" hide-details /></v-col>
        <v-col ref="list" cols="12" :class="{ 'under-search': stickySearch }" @keydown.enter="nextField">
          <v-empty-state v-if="hiddenByFilter" :icon="mdiMagnify" :title="$t(query.trim() ? 'dayForm.nothingFilledFound' : 'dayForm.nothingFilled')">
            <template #actions><v-btn variant="tonal" color="primary" @click="showEverything">{{ $t('dayForm.showEverything') }}</v-btn></template>
          </v-empty-state>
          <v-empty-state v-else-if="nothingFound" :icon="mdiMagnify" :title="$t('dayForm.nothing')" :text="$t('dayForm.askAdmin')">
            <template v-if="query.trim()" #actions><v-btn variant="tonal" color="primary" @click="clearSearch">{{ $t('dayForm.clearSearch') }}</v-btn></template>
          </v-empty-state>
          <v-expansion-panels v-else-if="sections.length > 0" ref="panels" :model-value="shownPanels" :readonly="filtered" multiple @update:model-value="opened = $event as SectionName[]">
            <v-expansion-panel v-for="section in sections" :key="section.key" :value="section.key">
              <v-expansion-panel-title>
                <span class="text-title-medium">{{ $t(titleOf(section.key)) }}</span>
                <!-- Метка одна: вторая перенесла бы заголовок и сдвинула поле во время ввода. -->
                <v-chip v-if="section.wrong > 0" size="small" color="error" class="ml-3">{{ $t('dayForm.wrong', { n: section.wrong }) }}</v-chip>
                <v-chip v-else-if="section.filled > 0" size="small" class="ml-3">{{ $t('dayForm.filled', { n: section.filled }) }}</v-chip>
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <DaySection
                  ref="lists" :section="section" :sizes-l="sizesL" :busy="busy" :searching="filtered" :hint="hintOf(section.key)" @edit="form.edit" @details="details = { id: $event }"
                />
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
          <InkFields v-if="shownInks.length > 0" :class="{ 'mt-4': sections.length > 0 }" :inks="shownInks" :busy="busy" @edit="form.editInk" />
          <p v-if="!nothingFound" class="mt-4">{{ $t('dayForm.askAdmin') }}</p>
        </v-col>
      </v-row>
      </v-col>
      </v-row>
    </template>
  </v-container>

  <v-footer v-if="day" app border="t" class="px-0">
    <!-- На широком экране кнопка стоит под формой, а не у края окна. -->
    <v-container class="py-0">
      <div ref="stageButtons" class="d-flex flex-wrap align-center justify-end ga-2">
      <span v-if="!mobile || !stage" class="flex-grow-1">{{ dirty ? $t('dayForm.changes', { n: changes }) : '' }}</span>
      <template v-if="stage && marked && !dirty">
        <v-btn variant="text" v-bind="stageButton" :disabled="busy" @click="mark(null)">{{ $t('stages.unmark') }}</v-btn>
        <v-btn color="primary" variant="flat" v-bind="stageButton" @click="goNext">{{ next ? $t('stages.next', { stage: $t(`stageShort.${next}`) }) : $t('stages.toDays') }}</v-btn>
      </template>
      <template v-else-if="stage">
        <v-btn ref="saveButton" variant="tonal" color="primary" v-bind="stageButton" :disabled="!dirty || busy" @click="save(form.save)">{{ $t(marked ? 'common.save' : 'stages.saveLater') }}</v-btn>
        <v-btn v-if="!marked && !dirty && progress!.filled === 0" color="primary" variant="outlined" v-bind="stageButton" :disabled="busy" @click="askingNone = true">{{ $t('stages.none') }}</v-btn>
        <v-btn v-else-if="!marked" color="primary" variant="flat" v-bind="stageButton" :loading="busy" @click="finish">{{ $t(dirty ? 'stages.saveDone' : 'stages.done') }}</v-btn>
      </template>
      <v-btn v-else ref="saveButton" color="primary" variant="flat" size="large" min-height="48" :disabled="!dirty" :loading="busy" @click="save(form.save)">{{ $t('common.save') }}</v-btn>
      </div>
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
  <ConfirmDialog
    v-if="stage" v-model="askingNone" :title="$t('stages.noneTitle')" :subtitle="`${$t(`stageShort.${stage}`)} · ${mobile ? formatDayBrief(date, locale as Locale, today) : formatDay(date, locale as Locale)}`" :text="$t('stages.noneText')"
    :action="$t('stages.none')" color="primary" :busy="busy" @confirm="markNone"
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
/* Длинная подпись на узком телефоне переносится, а не обрезается. */
.v-footer .text-wrap :deep(.v-btn__content) {
  white-space: normal;
}
/* Закреплённый поиск вместе с отступами занимает 64px. С этим запасом браузер не оставит под ним поле, на которое перешли с клавиатуры. */
.under-search,
.under-search :deep(:is(input, button)) {
  scroll-margin-top: 64px;
}
</style>
