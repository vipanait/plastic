<script setup lang="ts">
import { computed } from 'vue'
import ConveyorImage from '../../shared/ConveyorImage.vue'
import { useSession } from '../auth/session.ts'

const { me } = useSession()
const firstName = computed(() => me.value?.full_name.trim().split(/\s+/)[0] ?? '')
</script>

<template>
  <v-empty-state :text="$t('home.text')">
    <template #media><ConveyorImage class="mx-auto mb-6" style="max-width: 440px" /></template>
    <template #title><h1 class="text-headline-small">{{ $t('home.title', { name: firstName }) }}</h1></template>
  </v-empty-state>
</template>
