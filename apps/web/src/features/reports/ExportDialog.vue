<script setup lang="ts">
import { isWorkDate } from '@plastic/domain'
import { computed, ref } from 'vue'
import { useDisplay } from 'vuetify'
import { errorKey } from '../../shared/error-key.ts'
import { saveFile } from '../../shared/save-file.ts'
import { useSession } from '../auth/session.ts'
import { buildWorkbook } from './build-workbook.ts'
import { loadExport } from './load-export.ts'

const props = defineProps<{ from: string; to: string; today: string }>()
const emit = defineEmits<{ close: [] }>()
const { mobile } = useDisplay()
const { api } = useSession()
const from = ref(props.from)
const to = ref(props.to)
const busy = ref(false)
const progress = ref(0)
const failure = ref<string | null>(null)

const MAX_DAYS = 366
const valid = computed(() => {
  if (![from.value, to.value].every((date) => isWorkDate(date) && date >= '2000-01-01' && date <= props.today)) return false
  const days = (Date.parse(to.value) - Date.parse(from.value)) / 86_400_000 + 1
  return days >= 1 && days <= MAX_DAYS
})

async function download() {
  if (busy.value || !valid.value) return
  busy.value = true
  failure.value = null
  progress.value = 0
  try {
    const data = await loadExport(api, from.value, to.value, (percent) => { progress.value = percent })
    const name = from.value === to.value ? `TSA ${from.value}.xlsx` : `TSA ${from.value} - ${to.value}.xlsx`
    saveFile(name, await buildWorkbook(data), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    emit('close')
  } catch (cause) {
    failure.value = errorKey(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-dialog :model-value="true" max-width="480" :persistent="busy" @update:model-value="$emit('close')">
    <v-card :title="$t('export.open')">
      <v-card-text>
        <v-form id="export-form" class="d-flex flex-column ga-4" @submit.prevent="download">
          <v-alert v-if="failure" type="error" variant="tonal">{{ $t(failure) }}</v-alert>
          <p>{{ $t('export.text') }}</p>
          <div class="d-flex ga-4" :class="{ 'flex-column': mobile }">
            <v-text-field v-model="from" type="date" :max="today" :label="$t('export.from')" :disabled="busy" variant="outlined" hide-details />
            <v-text-field v-model="to" type="date" :max="today" :label="$t('export.to')" :disabled="busy" variant="outlined" hide-details />
          </div>
          <v-alert v-if="!valid" type="warning" variant="tonal" density="compact">{{ $t('export.wrongPeriod') }}</v-alert>
          <v-progress-linear v-if="busy" :model-value="progress" color="primary" :aria-label="$t('common.loading')" />
        </v-form>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="$emit('close')">{{ $t('common.cancel') }}</v-btn>
        <v-btn type="submit" form="export-form" color="primary" variant="flat" :disabled="!valid" :loading="busy">{{ $t('export.download') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
