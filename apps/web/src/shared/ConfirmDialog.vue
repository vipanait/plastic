<script setup lang="ts">
defineProps<{ title: string; subtitle?: string; text: string; action: string; color: string; busy: boolean }>()
const open = defineModel<boolean>({ required: true })
defineEmits<{ confirm: [] }>()
</script>

<template>
  <v-dialog v-model="open" max-width="440" :persistent="busy">
    <v-card :title="title" :subtitle="subtitle" :text="text">
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn :color="color" variant="flat" :loading="busy" @click="$emit('confirm')">{{ action }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
