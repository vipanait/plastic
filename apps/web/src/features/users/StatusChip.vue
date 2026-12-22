<script setup lang="ts">
import type { Member } from '@plastic/contracts'
import { computed } from 'vue'
import { displayStatus } from './use-users.ts'

const props = defineProps<{ member: Member }>()
const status = computed(() => displayStatus(props.member))
const colors = { active: 'success', invited: 'warning', blocked: 'error' } as const
</script>

<template>
  <v-chip :color="colors[status]" size="small">{{ $t(`status.${status}`) }}</v-chip>
</template>
