<script setup lang="ts">
import { type ReportSection, reportSectionSchema } from '@plastic/contracts'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { partNames } from '../../shared/sections.ts'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DaysGrid from './DaysGrid.vue'
import { gridParts } from './periods.ts'
import { useReportView } from './report-view.ts'

const props = defineProps<{ from: string; to: string }>()
const { d } = useI18n()
const { api } = useSession()
const { view, adjust } = useReportView()

const section = computed(() => reportSectionSchema.options.find((part) => part === view.value.section) ?? 'jenis')
const parts = computed(() => gridParts(props.from, props.to))
const part = computed(() => parts.value.find((item) => item.month === view.value.month) ?? parts.value.at(-1)!)
const months = computed(() => parts.value.map((item) => ({ value: item.month, title: d(new Date(`${item.month}-01T00:00:00`), { month: 'long', year: 'numeric' }) })))
const { data, error, loading, load, reload } = useLoad(() => api.reportDays(part.value.from, part.value.to, section.value))
watch(() => [part.value.from, part.value.to, section.value].join(), reload, { immediate: true })
whenShown(load)
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-4 mb-4">
      <v-btn-toggle
        :model-value="section" mandatory variant="outlined" color="primary" divided :aria-label="$t('report.section')" @update:model-value="adjust({ section: $event as ReportSection, product: undefined })"
      >
        <v-btn v-for="part in reportSectionSchema.options" :key="part" :value="part">{{ partNames[part] }}</v-btn>
      </v-btn-toggle>
      <v-select
        v-if="parts.length > 1" :model-value="part.month" :items="months" :label="$t('report.month')" variant="outlined" density="comfortable" hide-details max-width="280"
        @update:model-value="adjust({ month: $event })"
      />
    </div>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!data" />
    <DaysGrid v-if="data" :report="data" />
  </div>
</template>
