<script setup lang="ts">
import { computed, ref } from 'vue'
import { errorKey } from '../../shared/error-key.ts'
import { saveFile } from '../../shared/save-file.ts'
import { useSession } from '../auth/session.ts'
import { buildWorkbook } from './build-workbook.ts'
import { DataChangingError, loadExport } from './load-export.ts'
import PeriodFields from './PeriodFields.vue'
import { isPeriod } from './periods.ts'

const props = defineProps<{ from: string; to: string; today: string }>()
const emit = defineEmits<{ close: [] }>()
const { api } = useSession()
const from = ref(props.from)
const to = ref(props.to)
const busy = ref(false)
const progress = ref(0)
const failure = ref<string | null>(null)

const valid = computed(() => isPeriod(from.value, to.value, props.today))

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
    failure.value = cause instanceof DataChangingError ? 'export.changing' : errorKey(cause)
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
          <p>{{ $t('export.whole') }}</p>
          <PeriodFields v-model:from="from" v-model:to="to" :today="today" :disabled="busy" />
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
