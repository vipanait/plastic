<script setup lang="ts">
import type { ProductKind } from '@plastic/contracts'
import { computed } from 'vue'
import { monthOf } from './periods.ts'
import { type ReportView, useReportView } from './report-view.ts'

/** Название ведёт к движению позиции по дням, сразу к месяцу, где оно было. */
const props = defineProps<{ product: { id: string; name: string; kind: ProductKind; last_date?: string | null }; measure: ReportView['measure'] }>()
const { linkTo } = useReportView()
const to = computed(() => linkTo({
  view: 'tables', mode: 'days', section: props.product.kind === 'lem' ? 'lem' : 'jenis', product: props.product.id, measure: props.measure, q: '',
  detail: undefined, month: props.product.last_date ? monthOf(props.product.last_date) : undefined,
}))
</script>

<template>
  <RouterLink :to="to" class="text-primary">{{ product.name }}</RouterLink>
</template>
