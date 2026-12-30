<script setup lang="ts">
import { type Locale, type Stock, type StockShow, stockPartSchema, stockShowSchema, stockSortSchema } from '@plastic/contracts'
import { defaultSort } from '@plastic/domain'
import { mdiMagnify } from '@mdi/js'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { formatShortDay } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useQuantity } from '../../shared/numbers.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { type ReportView, useReportView } from './report-view.ts'
import StockCards from './StockCards.vue'
import StockTable from './StockTable.vue'

/** Остатки по справочнику на конец периода. Начало периода на них не влияет. */
const props = defineProps<{ from: string; date: string }>()
const { api } = useSession()
const { t, locale } = useI18n()
const { mobile } = useDisplay()
const format = useQuantity()
const { view, adjust } = useReportView()

const read = () => {
  const { show, part, q, sort, page } = view.value
  return api.reportStock(props.date, { show, part, q, sort, page })
}
const { data, error, loading, load, reload } = useLoad(read)
const asked = computed(() => JSON.stringify([props.date, view.value.show, view.value.part, view.value.q, view.value.sort, view.value.page]))
watch(asked, reload, { immediate: true })
// Пока вкладка открыта, работники вносят данные.
whenShown(load)
/** Прежний ответ: переключатель страниц стоит на месте, пока грузится новая, и не теряет фокус. */
const last = shallowRef<Stock | null>(null)
watch(data, (fresh) => { if (fresh) last.value = fresh })

/** Любой новый отбор начинается с первой страницы. */
const choose = (change: Partial<ReportView>) => adjust({ page: undefined, ...change })

const PAUSE = 300
const text = ref(view.value.q)
let timer: ReturnType<typeof setTimeout> | undefined
// Ищет сервер, поэтому ждём, пока человек допишет слово.
watch(text, (value) => {
  clearTimeout(timer)
  if ((value ?? '') !== view.value.q) timer = setTimeout(() => void choose({ q: value ?? '' }), PAUSE)
})
watch(() => view.value.q, (q) => { text.value = q })
onScopeDispose(() => clearTimeout(timer))

const shows = computed(() => stockShowSchema.options.map((value) => ({ value, title: t(`stock.show.${value}`) })))
const partTitles = { lem: 'kind.lem', lem_sale: 'stock.lemSale', raw: 'kind.raw', semi: 'kind.semi', finished: 'stock.finishedAll', pop_ice: 'line.pop_ice', waste: 'kind.waste', roll: 'kind.roll', pp_finished: 'kind.pp_finished', pp_raw: 'kind.pp_raw', pp_waste: 'kind.pp_waste' } as const
const parts = computed(() => [{ value: null, title: t('products.allKinds') }, ...stockPartSchema.options.map((value) => ({ value, title: t(partTitles[value]) }))])
const sorts = computed(() => stockSortSchema.options.map((value) => ({ value, title: t(`stock.sort.${value}`) })))
const sort = computed(() => view.value.sort ?? defaultSort(view.value.show))
const filtered = computed(() => view.value.show !== 'all' || view.value.part !== undefined || view.value.q !== '' || view.value.sort !== undefined)
function reset() {
  clearTimeout(timer)
  text.value = ''
  void choose({ show: 'all', part: undefined, q: '', sort: undefined })
}
</script>

<template>
  <div>
    <h2 class="text-title-large mb-4">{{ $t('stock.onDate', { date: formatShortDay(date, locale as Locale) }) }}</h2>
    <v-row density="comfortable" class="mb-2">
      <v-col cols="12" md="6">
        <v-text-field
          v-model="text" type="text" maxlength="80" :label="$t('stock.search')" :prepend-inner-icon="mdiMagnify" clearable variant="outlined" density="comfortable" hide-details
        />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select :model-value="view.part ?? null" :items="parts" :label="$t('products.kindFilter')" variant="outlined" density="comfortable" hide-details @update:model-value="choose({ part: $event ?? undefined })" />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select :model-value="sort" :items="sorts" :label="$t('stock.sortBy')" variant="outlined" density="comfortable" hide-details @update:model-value="choose({ sort: $event })" />
      </v-col>
    </v-row>
    <v-chip-group :model-value="view.show" mandatory column color="primary" :aria-label="$t('stock.quick')" @update:model-value="choose({ show: $event as StockShow, sort: undefined })">
      <v-chip v-for="item in shows" :key="item.value" :value="item.value" filter variant="outlined" style="height: auto; min-height: 32px" :aria-pressed="view.show === item.value"><span class="text-wrap">{{ item.title }}</span></v-chip>
    </v-chip-group>
    <p class="text-body-small text-medium-emphasis mt-1 mb-3">{{ $t('stock.limits') }}</p>

    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <span class="text-body-medium" aria-live="polite"><template v-if="data">{{ $t('stock.found', { n: data.total }, data.total) }}<template v-if="view.part && data.total > 0"> · {{ $t('stock.weight', { kg: format(data.kg) }) }}</template></template></span>
      <v-btn v-if="filtered" variant="text" color="primary" @click="reset">{{ $t('products.reset') }}</v-btn>
    </div>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!data" />
    <!-- Не удалось обновить: прежние числа остаются под сообщением. -->
    <template v-if="data">
      <v-card v-if="data.items.length === 0" flat border rounded="lg"><v-card-text>{{ $t('report.noMatches') }}</v-card-text></v-card>
      <StockCards v-else-if="mobile" :items="data.items" :from="from" />
      <v-card v-else flat border rounded="lg"><StockTable :items="data.items" :from="from" /></v-card>
    </template>
    <v-pagination v-if="last && last.pages > 1" class="mt-4" :model-value="data?.page ?? Number(view.page ?? 1)" :length="last.pages" :total-visible="mobile ? 3 : 7" @update:model-value="adjust({ page: String($event) })" />
    <p class="text-body-small text-medium-emphasis mt-4">{{ $t('stock.usageNote') }}</p>
  </div>
</template>
