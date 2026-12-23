<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Conflict } from './use-day.ts'

const props = defineProps<{ conflicts: Conflict[]; busy: boolean }>()
defineEmits<{ resolve: [choices: ('mine' | 'theirs')[]] }>()
const { t } = useI18n()
const choices = ref<('mine' | 'theirs')[]>(props.conflicts.map(() => 'mine'))
const value = (column: Conflict['column'], whole: string, part: string) =>
  part ? `${whole} (${t(column === 'in' ? 'dayForm.returned' : 'dayForm.outOther')}: ${part})` : whole
</script>

<template>
  <v-dialog :model-value="true" max-width="480" scrollable persistent>
    <v-card :title="$t('conflict.title')">
      <v-card-text>
        <p class="mb-4">{{ $t('conflict.text') }}</p>
        <v-radio-group
          v-for="(conflict, index) in conflicts" :key="`${conflict.productId} ${conflict.column}`" v-model="choices[index]" :disabled="busy"
          :label="`${conflict.name}: ${$t(`dayForm.${conflict.column}`)}`"
        >
          <v-radio value="mine" :label="$t('conflict.mine', { value: value(conflict.column, conflict.mine, conflict.minePart) })" />
          <v-radio value="theirs" :label="$t('conflict.theirs', { value: value(conflict.column, conflict.theirs, conflict.theirsPart) })" />
        </v-radio-group>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn color="primary" variant="flat" :loading="busy" @click="$emit('resolve', choices)">{{ $t('conflict.save') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
