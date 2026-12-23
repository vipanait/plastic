<script setup lang="ts">
import type { DayHistory, Locale } from '@plastic/contracts'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatTime } from '../../shared/dates.ts'
import { errorKey } from '../../shared/error-key.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useQuantity } from '../../shared/numbers.ts'
import { useSession } from '../auth/session.ts'

const props = defineProps<{ date: string; productId?: string | undefined }>()
const open = defineModel<boolean>({ required: true })
const { api } = useSession()
const { t, locale } = useI18n()
const format = useQuantity()
const history = ref<DayHistory | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

async function load() {
  loading.value = true
  try {
    history.value = await api.dayHistory(props.date, props.productId)
    error.value = null
  } catch (cause) {
    error.value = errorKey(cause)
  } finally {
    loading.value = false
  }
}
onMounted(load)

type Item = DayHistory['changes'][number]['items'][number]
const fields = [['in', 'dayForm.in'], ['returned', 'dayForm.returned'], ['out', 'dayForm.out'], ['out_other', 'dayForm.outOther']] as const
/** Только то, что изменилось. */
function lines({ before, after, confirmed }: Item): string[] {
  const numbers = fields.filter(([field]) => before[field] !== after[field]).map(([field, label]) => `${t(label)}: ${format(before[field])} → ${format(after[field])}`)
  const reason = after.out_reason && after.out_reason !== before.out_reason ? [`${t('dayForm.reason')}: ${t(`outReason.${after.out_reason}`)}`] : []
  const auto = after.in_is_auto && (before.in !== after.in || !before.in_is_auto) ? [`${t('dayForm.in')}: ${t('history.auto')}`] : []
  const manual = before.in_is_auto && !after.in_is_auto ? [`${t('dayForm.in')}: ${t('history.manual')}`] : []
  return [...numbers, ...reason, ...auto, ...manual, ...confirmed.map((code) => t('history.confirmed', { what: t(`warning.${code}`) }))]
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" scrollable>
    <v-card :title="$t('history.title')">
      <v-card-text>
        <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
        <LoadingState v-else-if="!history" />
        <template v-else>
          <p v-if="history.changes.length === 0 && !history.imported">{{ $t('history.empty') }}</p>
          <v-card
            v-for="(change, index) in history.changes" :key="index" variant="outlined" class="mb-3" density="compact"
            :title="change.by.name" :subtitle="`${$t(`role.${change.by.role}`)} · ${formatTime(change.at, locale as Locale)}`"
          >
            <v-card-text>
              <div v-for="item in change.items" :key="item.product_id" class="mb-2">
                <div class="font-weight-medium text-break">{{ item.name }}</div>
                <div v-for="line in lines(item)" :key="line">{{ line }}</div>
              </div>
            </v-card-text>
          </v-card>
          <p v-if="history.imported">{{ $t('history.imported') }}</p>
        </template>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn color="primary" @click="open = false">{{ $t('dayForm.done') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
