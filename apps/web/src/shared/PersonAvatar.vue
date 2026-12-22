<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ name: string }>()
const initials = computed(() => {
  const words = props.name.trim().split(/\s+/)
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => [...(word ?? '')][0] ?? '').join('').toUpperCase()
})
</script>

<template>
  <v-avatar aria-hidden="true" color="soft">{{ initials }}</v-avatar>
</template>
