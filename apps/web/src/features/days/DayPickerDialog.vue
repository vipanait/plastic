<script setup lang="ts">
import { ref, watch } from 'vue'
import { toWorkDate } from '../../shared/dates.ts'
import { useNotice } from '../../shared/notice.ts'
import { useSession } from '../auth/session.ts'

const props = defineProps<{ today: string; firstOpen: string | null }>()
const open = defineModel<boolean>({ required: true })
defineEmits<{ pick: [date: string] }>()

const { api } = useSession()
const notice = useNotice()
const [year, month] = [ref(Number(props.today.slice(0, 4))), ref(Number(props.today.slice(5, 7)) - 1)]
const filled = ref<string[]>([])

/** Отметки дней с записями за показанный месяц. */
async function loadMonth() {
  const first = toWorkDate(new Date(year.value, month.value, 1))
  const last = toWorkDate(new Date(year.value, month.value + 1, 0))
  const from = props.firstOpen && props.firstOpen > first ? props.firstOpen : first
  const to = last > props.today ? props.today : last
  if (from > to) return
  try {
    const { days } = await api.listDays({ from, to })
    filled.value = [...new Set([...filled.value, ...days.filter((day) => day.status !== 'empty').map((day) => day.date)])]
  } catch (error) {
    // Без отметок календарь всё равно работает.
    notice.fail(error)
  }
}
watch(open, (now) => { if (now) void loadMonth() }, { immediate: true })
watch([year, month], loadMonth)
</script>

<template>
  <v-dialog v-model="open" max-width="360">
    <v-card>
      <v-date-picker
        v-model:year="year" v-model:month="month" :min="firstOpen ?? undefined" :max="today" :events="filled" event-color="primary"
        :title="$t('days.other')" hide-header width="100%" @update:model-value="$emit('pick', toWorkDate($event as Date))"
      />
      <v-card-text v-if="firstOpen" class="pt-0">{{ $t('days.askAdmin') }}</v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn @click="open = false">{{ $t('common.cancel') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
