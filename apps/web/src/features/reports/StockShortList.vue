<script setup lang="ts">
import type { Locale, ReportCharts } from '@plastic/contracts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatShortDay } from '../../shared/dates.ts'
import { useAmount, useCover } from './cover.ts'
import ProductLink from './ProductLink.vue'
import { useReportView } from './report-view.ts'

/** Сырьё, которое кончится раньше остального. Порядок задаёт сервер. */
const props = defineProps<{ stock: ReportCharts['stock']; /** На какой день остаток. */ date: string }>()
const { locale } = useI18n()
const { linkTo } = useReportView()
const amount = useAmount()
const cover = useCover()
const SHORT = 3
const rows = computed(() => props.stock.slice(0, SHORT))
</script>

<template>
  <v-card flat border rounded="lg">
    <v-card-item>
      <v-card-title tag="h2" class="text-wrap">{{ $t('stock.title') }}</v-card-title>
      <template #append>
        <v-btn variant="text" color="primary" :active="false" :to="linkTo({ view: 'stock', part: 'raw', sort: 'cover' })">{{ $t('stock.viewAll') }}</v-btn>
      </template>
    </v-card-item>
    <v-card-text>
      <p class="text-body-medium text-medium-emphasis mb-2">{{ stock.length > 0 ? $t('stock.basis', { date: formatShortDay(date, locale as Locale) }) : $t('stock.noUsage') }}</p>
      <v-table v-if="rows.length > 0">
        <tbody>
          <tr v-for="row in rows" :key="row.product_id">
            <td class="text-break px-0 py-2"><ProductLink :product="{ id: row.product_id, name: row.name, kind: 'raw', line: row.line }" measure="closing" /><div v-if="Number(row.closing) > 0" class="text-body-small text-medium-emphasis">{{ amount(row.closing, row.unit) }}</div></td>
            <td class="text-end px-0 py-2 font-weight-medium">{{ cover(row) }}</td>
          </tr>
        </tbody>
      </v-table>
    </v-card-text>
  </v-card>
</template>
