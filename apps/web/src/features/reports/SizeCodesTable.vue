<script setup lang="ts">
import type { TotalsReport } from '@plastic/contracts'
import { mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { foldName } from '../../shared/fold-name.ts'
import { useQuantity } from '../../shared/numbers.ts'
import { useKept } from '../../shared/use-kept.ts'
import { useReportView } from './report-view.ts'
import { useSearch } from './use-search.ts'

const props = defineProps<{ codes: TotalsReport['all_size_codes'] }>()
const { t } = useI18n()
const format = useQuantity()
const { view, adjust } = useReportView()
const query = useSearch()
const sortBy = useKept<{ key: string; order: 'asc' | 'desc' }[]>('codesSort', [])

const fits = { all: () => true, nonzero: (closing: string) => closing !== '0', zero: (closing: string) => closing === '0' }
/** Код — это строка: «10» находит 103 и 108. Порядок кодов по ширине задаёт сервер. */
const rows = computed(() => props.codes.map((row, order) => ({ ...row, order }))
  .filter(({ code, closing }) => fits[view.value.codes](closing) && foldName(code).includes(foldName(query.value))))
const headers = computed(() => [
  { key: 'order', title: t('report.sizeCode') },
  { key: 'closing', title: `${t('dayForm.closing')}, kg`, align: 'end' as const, sort: (a: string, b: string) => Number(a) - Number(b) },
])
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-4 mb-2">
      <v-text-field
        v-model="query" type="text" maxlength="80" :placeholder="$t('report.codeSearch')" :aria-label="$t('report.codeSearch')" :prepend-inner-icon="mdiMagnify"
        variant="outlined" density="comfortable" hide-details min-width="200" max-width="320"
      />
      <v-btn-toggle
        :model-value="view.codes" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.codeFilter')" @update:model-value="adjust({ codes: $event })"
      >
        <v-btn value="nonzero">{{ $t('report.nonZero') }}</v-btn>
        <v-btn value="all">{{ $t('report.all') }}</v-btn>
        <v-btn value="zero">{{ $t('report.zero') }}</v-btn>
      </v-btn-toggle>
    </div>
    <v-data-table
      v-model:sort-by="sortBy" :headers="headers" :items="rows" item-value="code" :items-per-page="-1" :mobile="false" hide-default-footer :no-data-text="$t('report.noMatches')"
    >
      <template #[`item.order`]="{ item }">{{ item.code }}</template>
      <template #[`item.closing`]="{ item }">{{ format(item.closing) }}</template>
    </v-data-table>
  </div>
</template>
