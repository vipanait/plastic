<script setup lang="ts">
import type { StageInfo } from '@plastic/contracts'
import { mdiCheckCircleOutline, mdiCircleHalfFull, mdiCircleOutline, mdiMinusCircleOutline } from '@mdi/js'

defineProps<{ status: StageInfo['status'] }>()
const looks = {
  done: { icon: mdiCheckCircleOutline, color: 'success' },
  none: { icon: mdiMinusCircleOutline, color: 'success' },
  started: { icon: mdiCircleHalfFull, color: 'warning' },
  empty: { icon: mdiCircleOutline, color: undefined },
}
</script>

<template>
  <v-chip size="small" :color="looks[status].color" :prepend-icon="looks[status].icon">{{ $t(`stageStatus.${status}`) }}</v-chip>
</template>
