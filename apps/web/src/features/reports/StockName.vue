<script setup lang="ts">
import type { Stock } from '@plastic/contracts'
import { computed } from 'vue'
import ProductLink from './ProductLink.vue'
import { useReportView } from './report-view.ts'

/** Название ведёт к движению по дням, а если в периоде движения не было — в отчёт за день, где оно было последний раз. */
const props = defineProps<{ item: Stock['items'][number]; from: string }>()
const { periodLink } = useReportView()
const date = computed(() => props.item.last_move ?? props.item.last_count)
const earlier = computed(() => (date.value && date.value < props.from ? periodLink({ from: date.value, to: date.value }, { product: props.item.id }) : null))
</script>

<template>
  <span class="text-break">
    <RouterLink v-if="earlier" :to="earlier" class="text-primary">{{ item.name }}</RouterLink>
    <ProductLink v-else-if="date" :product="item" measure="closing" :date="date" />
    <template v-else>{{ item.name }}</template>
    <v-chip v-if="item.status === 'hidden'" size="x-small" class="ms-2">{{ $t('products.hidden') }}</v-chip>
  </span>
</template>
