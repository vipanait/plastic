import type { DayList, WorkDay } from '@plastic/contracts'
import { addDays, WORKER_DAYS } from '@plastic/domain'
import { computed, ref } from 'vue'
import type { Api } from '../../shared/api-client.ts'
import { noStages } from './stages.ts'
import { errorKey } from '../../shared/error-key.ts'

export function useDays(api: Pick<Api, 'listDays'>) {
  const list = ref<DayList | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    loading.value = true
    try {
      list.value = await api.listDays()
      error.value = null
    } catch (cause) {
      error.value = errorKey(cause)
    } finally {
      loading.value = false
    }
  }

  /** Последние 7 дней от старых к новым, сегодняшний последний. День без записей тоже в списке: пропуск должно быть видно. */
  const recent = computed(() => {
    if (!list.value) return []
    const { today, days } = list.value
    const known = new Map(days.map((day) => [day.date, day]))
    return Array.from({ length: WORKER_DAYS }, (_, place) => addDays(today, place + 1 - WORKER_DAYS))
      .map((date): Partial<WorkDay> & Pick<WorkDay, 'date' | 'status' | 'stages'> => known.get(date) ?? { date, status: 'empty', stages: noStages })
  })
  return { list, recent, loading, error, load }
}
