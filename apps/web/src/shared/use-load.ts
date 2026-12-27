import { ref, shallowRef } from 'vue'
import { errorKey } from './error-key.ts'

/** Читает данные страницы. Если за время ответа спросили другое, старый ответ не показывается. */
export function useLoad<T>(read: () => Promise<T>) {
  const data = shallowRef<T | null>(null)
  const loading = ref(false)
  /** Ключ текста ошибки. */
  const error = ref<string | null>(null)
  let last = 0

  async function load(): Promise<void> {
    const mine = ++last
    loading.value = true
    try {
      const fresh = await read()
      if (mine !== last) return
      data.value = fresh
      error.value = null
    } catch (cause) {
      if (mine === last) error.value = errorKey(cause)
    } finally {
      if (mine === last) loading.value = false
    }
  }
  /** Показывает загрузку вместо прежних данных: они относятся к другому дню или месяцу. */
  function reload(): Promise<void> {
    data.value = null
    error.value = null
    return load()
  }
  /** Ответ, который ещё идёт, уже не нужен. */
  function cancel(): void {
    last++
    data.value = null
    error.value = null
    loading.value = false
  }
  return { data, loading, error, load, reload, cancel }
}
