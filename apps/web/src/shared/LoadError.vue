<script setup lang="ts">
import { mdiAlertCircleOutline } from '@mdi/js'

defineProps<{ text: string | null; busy?: boolean }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <v-empty-state :icon="mdiAlertCircleOutline" role="alert" :text="text ? $t(text) : ''">
    <template #actions>
      <v-btn color="primary" variant="flat" :loading="busy" @click="$emit('retry')">{{ $t('common.retry') }}</v-btn>
    </template>
  </v-empty-state>
</template>
