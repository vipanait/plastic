<script setup lang="ts">
import type { Changes, Locale } from '@plastic/contracts'
import { changeReasonSchema } from '@plastic/contracts'
import { mdiHistory } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDayBrief, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { returnFocus } from '../../shared/return-focus.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { useChangeLines } from '../days/change-lines.ts'
import DayHistoryDialog from '../days/DayHistoryDialog.vue'
import { useAmount } from './cover.ts'
import { useReportView } from './report-view.ts'

/** Необычные операции за рабочие даты периода. Это журнал, а не список дел: числа могли уже исправить. */
const props = defineProps<{ from: string; to: string }>()
const { api } = useSession()
const { t, locale } = useI18n()
const amount = useAmount()
const lines = useChangeLines()
const { view, adjust } = useReportView()

const read = (cursor?: string) => api.reportChanges(props.from, props.to, { reason: view.value.reason, product_id: view.value.product, cursor })
/** Следующие страницы. */
const more = ref<Changes[]>([])
const { data, error, loading, load, reload } = useLoad(() => read())
const next = useLoad(() => read(cursor.value!))
const { error: nextError, loading: nextLoading } = next
const cursor = computed(() => (more.value.at(-1) ?? data.value)?.next_cursor ?? null)
const items = computed(() => [data.value, ...more.value].flatMap((page) => page?.items ?? []))
watch(next.data, (page) => { if (page) more.value = [...more.value, page] })
watch(() => [props.from, props.to, view.value.reason, view.value.product].join(), () => {
  more.value = []
  // Ответ на прежнюю страницу больше не нужен.
  next.cancel()
  void reload()
}, { immediate: true })
// Уже раскрытые страницы не сбрасываем: человек их читает. Первая не должна обновиться и под ту, что ещё грузится.
whenShown(async () => { if (more.value.length === 0 && !nextLoading.value) await load() })

const reasons = computed(() => [{ value: null, title: t('review.allReasons') }, ...changeReasonSchema.options.map((value) => ({ value, title: t(`review.${value}`) }))])
/** Выбранная позиция остаётся в списке, даже если в новом периоде её нет. */
const products = computed(() => {
  const found = data.value?.products ?? []
  const missing = view.value.product && data.value && !found.some(({ id }) => id === view.value.product) ? [{ id: view.value.product, name: t('report.itemMissing') }] : []
  return [{ id: null, name: t('review.allItems') }, ...found, ...missing]
})
const filtered = computed(() => view.value.reason !== undefined || view.value.product !== undefined)
const reset = () => adjust({ reason: undefined, product: undefined })

const history = ref<{ date: string; productId: string } | null>(null)
const showHistory = computed({ get: () => history.value !== null, set: (shown) => { if (!shown) history.value = null } })
returnFocus(showHistory)
</script>

<template>
  <section style="scroll-margin-top: 80px">
    <h3 class="text-title-medium mt-0 mb-1">{{ $t('review.changesTitle') }}<template v-if="data"> ({{ data.total }})</template></h3>
    <p class="text-body-medium text-medium-emphasis mb-4">{{ $t('review.changesNote') }}</p>
    <v-row density="comfortable" class="mb-2">
      <v-col cols="12" sm="6">
        <v-select
          :model-value="view.reason ?? null" :items="reasons" :label="$t('review.reason')" variant="outlined" density="comfortable" hide-details @update:model-value="adjust({ reason: $event ?? undefined })"
        />
      </v-col>
      <v-col cols="12" sm="6">
        <v-autocomplete
          :model-value="data ? (view.product ?? null) : null" :items="products" item-value="id" item-title="name" :label="$t('productForm.name')" :loading="loading" variant="outlined" density="comfortable" hide-details
          @update:model-value="adjust({ product: $event ?? undefined })"
        />
      </v-col>
    </v-row>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!data" />
    <template v-if="data">
      <v-card v-if="items.length === 0" flat border rounded="lg">
        <v-card-text>{{ $t(filtered ? 'report.noMatches' : 'review.noChanges') }}</v-card-text>
        <v-card-actions v-if="filtered"><v-btn color="primary" @click="reset">{{ $t('products.reset') }}</v-btn></v-card-actions>
      </v-card>
      <v-card v-for="item in items" :key="item.id" flat border rounded="lg" class="mb-3">
        <v-card-item>
          <v-card-title tag="h4" class="text-wrap text-break my-0">{{ item.product.name }}</v-card-title>
          <v-card-subtitle class="text-wrap">{{ $t('review.workDate', { date: formatDayBrief(item.date, locale as Locale, to) }) }}</v-card-subtitle>
        </v-card-item>
        <v-card-text class="pb-2">
          <div class="d-flex flex-wrap ga-2 mb-2">
            <v-chip v-for="reason in item.reasons" :key="`${reason.code} ${reason.column}`" size="small" style="height: auto; min-height: 26px">
              <span class="text-wrap">{{ $t(`review.${reason.code}`) }}<template v-if="reason.column"> ({{ $t(`dayForm.${reason.column}`) }})</template></span>
            </v-chip>
          </div>
          <div v-for="line in lines(item, (qty) => amount(qty, item.product.unit))" :key="line" class="text-body-large">{{ line }}</div>
          <p class="text-medium-emphasis mt-2">{{ $t('review.saved', { time: formatTime(item.at, locale as Locale, item.date), name: item.by?.name ?? '–' }) }}</p>
        </v-card-text>
        <v-card-actions>
          <v-btn color="primary" :prepend-icon="mdiHistory" :aria-label="`${$t('history.open')}: ${item.product.name}, ${formatDayBrief(item.date, locale as Locale, to)}`" @click="history = { date: item.date, productId: item.product.id }">{{ $t('history.open') }}</v-btn>
        </v-card-actions>
      </v-card>
      <template v-if="cursor">
        <LoadError v-if="nextError" :text="nextError" :busy="nextLoading" @retry="next.load" />
        <v-btn v-else variant="tonal" color="primary" block min-height="48" :loading="nextLoading" @click="next.load">{{ $t('review.more', { n: items.length, total: data.total }) }}</v-btn>
      </template>
    </template>
    <DayHistoryDialog v-if="history" v-model="showHistory" :date="history.date" :product-id="history.productId" />
  </section>
</template>
