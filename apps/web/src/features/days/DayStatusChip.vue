<script setup lang="ts">
import type { DayStatus } from '@plastic/contracts'
import { mdiCheckCircleOutline, mdiCircleHalfFull, mdiCircleOutline } from '@mdi/js'

defineProps<{ status: DayStatus }>()
const looks = {
  full: { icon: mdiCheckCircleOutline, color: 'success' },
  partial: { icon: mdiCircleHalfFull, color: 'warning' },
  empty: { icon: mdiCircleOutline, color: undefined },
}
</script>

<template>
  <v-chip size="small" :color="looks[status].color" :prepend-icon="looks[status].icon">{{ $t(`dayStatus.${status}`) }}</v-chip>
</template>
