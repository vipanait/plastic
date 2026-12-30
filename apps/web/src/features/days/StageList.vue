<script setup lang="ts">
import type { DayStage, DayStages, Locale } from '@plastic/contracts'
import { mdiChevronRight } from '@mdi/js'
import { dayStages } from '@plastic/domain'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { formatTime } from '../../shared/dates.ts'
import StageChip from './StageChip.vue'

/** narrow — список сбоку от формы: статус под названием, без подробностей. */
defineProps<{ date: string; stages: DayStages; narrow?: boolean }>()
const { locale } = useI18n()
const route = useRoute()
// Вместе со строкой запроса сохраняется и возврат в отчёт.
const link = (date: string, stage: DayStage) => ({ path: `/days/${date}/${stage}`, query: route.query })
</script>

<template>
  <v-list border rounded="lg" class="py-0" :lines="narrow ? 'one' : 'two'">
    <v-list-item v-for="(stage, n) in dayStages" :key="stage" :to="link(date, stage)" :border="n > 0 ? 't' : false" color="primary" min-height="56">
      <v-list-item-title class="text-title-medium text-wrap">{{ $t(`stage.${stage}`) }}</v-list-item-title>
      <StageChip v-if="narrow" :status="stages[stage].status" class="mt-1" />
      <template v-else>
        <div v-if="stages[stage].filled > 0" class="text-body-medium text-medium-emphasis">{{ $t('dayForm.filled', { n: stages[stage].filled }) }}</div>
        <div v-if="stages[stage].marked_by && stages[stage].marked_at" class="text-body-medium text-medium-emphasis text-break">
          {{ $t('stages.markedBy', { name: stages[stage].marked_by, time: formatTime(stages[stage].marked_at!, locale as Locale) }) }}
        </div>
      </template>
      <template v-if="!narrow" #append><StageChip :status="stages[stage].status" /><v-icon :icon="mdiChevronRight" class="ml-2" /></template>
    </v-list-item>
  </v-list>
</template>
