<script setup lang="ts">
import type { Locale, ReportDays } from '@plastic/contracts'
import { mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { formatShortDay } from '../../shared/dates.ts'
import { foldName } from '../../shared/fold-name.ts'
import { useQuantity } from '../../shared/numbers.ts'
import { datesBetween, monthOf } from './periods.ts'
import { useReportView } from './report-view.ts'
import { useSearch } from './use-search.ts'

const props = defineProps<{ report: ReportDays }>()
const { t, d, locale } = useI18n()
const { mobile } = useDisplay()
const format = useQuantity()
const { view, adjust, periodLink } = useReportView()
const measure = computed(() => view.value.measure)
const query = useSearch()

const dates = computed(() => datesBetween(props.report.from, props.report.to))
/** Числа достаточно, пока период внутри одного месяца. */
const dayTitle = (date: string) => (monthOf(props.report.from) === monthOf(props.report.to) ? String(Number(date.slice(8))) : d(new Date(`${date}T00:00:00`), { day: 'numeric', month: 'short' }))
const headers = computed(() => [
  { key: 'name', title: t('productForm.name'), fixed: true, sortable: false, minWidth: mobile.value ? 140 : 260 },
  ...(measure.value === 'closing' ? [{ key: 'opening', title: t('dayForm.opening'), align: 'end' as const, sortable: false }] : []),
  ...dates.value.map((date) => ({ key: date, title: dayTitle(date), align: 'end' as const, sortable: false })),
])
/** Нули прихода и расхода не показываем: так видно, в какие дни что-то было. */
const show = (value: string) => (value === '0' && measure.value !== 'closing' ? '' : format(value))
/** Одна позиция, если пришли по ссылке. Её может не быть: ссылка старая или в этом месяце её не было. */
const chosen = computed(() => props.report.products.find((product) => product.id === view.value.product))
const fits = (product: ReportDays['products'][number]) => (view.value.product ? product.id === view.value.product : foldName(product.name).includes(foldName(query.value)))
const rows = computed(() => props.report.products.filter(fits).map((product) => {
  const days = new Map(product.days.map((day) => [day.date, day]))
  let balance = product.opening
  const cells = dates.value.map((date): [string, string] => {
    const day = days.get(date)
    balance = day?.closing ?? balance
    return [date, show(measure.value === 'closing' ? balance : (day?.[measure.value] ?? '0'))]
  })
  return { id: product.id, name: product.name, opening: format(product.opening), ...Object.fromEntries(cells) }
}))
</script>

<template>
  <div>
    <v-chip v-if="view.product" closable color="primary" variant="tonal" class="mb-4" :close-label="$t('report.closeFilter')" @click:close="adjust({ product: undefined })">
      {{ chosen ? $t('report.item', { name: chosen.name }) : $t('report.itemMissing') }}
    </v-chip>
    <v-row density="comfortable" class="mb-2">
      <v-col cols="12" md="6">
        <v-text-field
          v-model="query" :disabled="Boolean(view.product)" type="text" maxlength="80" :placeholder="$t('dayForm.searchPlaceholder')" :aria-label="$t('products.search')" :prepend-inner-icon="mdiMagnify"
          variant="outlined" density="comfortable" hide-details
        />
      </v-col>
      <v-col cols="12" md="6">
        <v-btn-toggle
          :model-value="measure" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.measure')" @update:model-value="adjust({ measure: $event })"
        >
          <v-btn v-for="key in (['in', 'out', 'closing'] as const)" :key="key" :value="key">{{ $t(`dayForm.${key}`) }}</v-btn>
        </v-btn-toggle>
      </v-col>
    </v-row>
    <v-card flat border rounded="lg">
      <v-data-table-virtual :headers="headers" :items="rows" item-value="id" density="compact" fixed-header :height="view.product ? undefined : '65vh'" :mobile="false" :no-data-text="$t(view.product ? 'report.itemMissing' : report.products.length === 0 ? 'report.nothing' : 'report.noMatches')">
        <!-- Дата открывает отчёт за этот день, с тем же фильтром позиции. -->
        <template v-for="date in dates" :key="date" #[`header.${date}`]>
          <RouterLink :to="periodLink({ from: date, to: date })" class="text-primary" :aria-label="$t('charts.openDay', { date: formatShortDay(date, locale as Locale) })">{{ dayTitle(date) }}</RouterLink>
        </template>
      </v-data-table-virtual>
    </v-card>
  </div>
</template>
