<script setup lang="ts">
import QuantityField from './QuantityField.vue'
import { type InkField, inkNames, type InkRow, placeId } from './use-day.ts'

defineProps<{ inks: InkRow[]; busy: boolean }>()
defineEmits<{ edit: [field: InkField, text: string] }>()
</script>

<template>
  <v-card flat border rounded="lg" :title="$t('stages.inks')">
    <v-card-text>
      <p class="text-body-medium text-medium-emphasis mb-4">{{ $t('stages.inksHint') }}</p>
      <v-row density="comfortable">
        <v-col v-for="ink in inks" :key="ink.field" cols="12" sm="6">
          <QuantityField
            :id="placeId(ink.field, 'out')" :model-value="ink.text" :title="$t(`stages.${ink.field}`)" :label="`${inkNames[ink.field]}: ${$t('dayForm.out')}`" :wrong="ink.wrong" :busy="busy" column="out"
            @update:model-value="$emit('edit', ink.field, $event)"
          />
        </v-col>
      </v-row>
    </v-card-text>
  </v-card>
</template>
