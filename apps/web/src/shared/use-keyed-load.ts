import { type MaybeRefOrGetter, toValue, watch } from 'vue'
import { useLoad } from './use-load.ts'
import { whenShown } from './when-shown.ts'

/**
 * Загрузка для части страницы, которую показывают не всегда. key — что показано, пусто — сейчас не нужно.
 * Вернулись к тому же — данные прежние, нового запроса нет.
 */
export function useKeyedLoad<T>(key: MaybeRefOrGetter<string | null>, read: () => Promise<T>) {
  const { data, error, loading, load, reload } = useLoad(read)
  let loaded: string | null = null
  watch(() => toValue(key), (now) => {
    if (now === null || now === loaded) return
    loaded = now
    void reload()
  }, { immediate: true })
  whenShown(() => {
    if (toValue(key) !== null) return load()
    // Пока вкладку не видно, данные могли устареть: прочитаем их при возврате.
    loaded = null
  })
  return { data, error, loading, load }
}
