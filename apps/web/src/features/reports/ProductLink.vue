<script setup lang="ts">
import type { ProductKind, ProductLine } from '@plastic/contracts'
import { partOf } from '@plastic/domain'
import { computed } from 'vue'
import { monthOf } from './periods.ts'
import { type ReportView, useReportView } from './report-view.ts'

/** Название ведёт к движению позиции по дням, сразу к месяцу, где оно было. */
const props = defineProps<{ product: { id: string; name: string; kind: ProductKind; line: ProductLine | null } & Partial<Record<'last_in' | 'last_out' | 'last_date', string | null>>; measure: ReportView['measure']; /** Нужный день, если он известен. */ date?: string }>()
const lastDates = { in: 'last_in', out: 'last_out', closing: 'last_date' } as const
const date = computed(() => props.date ?? props.product[lastDates[props.measure]])
const { linkTo } = useReportView()
const to = computed(() => linkTo({
  view: 'tables', mode: 'days', section: partOf(props.product), product: props.product.id, measure: props.measure, q: '',
  detail: undefined, month: date.value ? monthOf(date.value) : undefined,
}))
</script>

<template>
  <RouterLink :to="to" class="text-primary">{{ product.name }}</RouterLink>
</template>
