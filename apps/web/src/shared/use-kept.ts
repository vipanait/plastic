import { type Ref, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

type Kept = Record<string, unknown>
const kept = (): Kept => ((history.state as { kept?: Kept } | null)?.kept ?? {})

/**
 * Состояние, которое остаётся за страницей в истории браузера: возвращается по кнопке «Назад» и после перезагрузки, а в адрес не попадает.
 * Подходит только для данных, которые записываются в JSON.
 */
export function useKept<T>(name: string, initial: T): Ref<T> {
  const route = useRoute()
  const value = ref(kept()[name] ?? initial) as Ref<T>
  // Через JSON: реактивные объекты Vue история не принимает.
  const keep = () => history.replaceState({ ...(history.state as object | null), kept: { ...kept(), [name]: JSON.parse(JSON.stringify(value.value)) as unknown } }, '')
  watch(value, keep, { deep: true })
  // Вернулись на прежнюю страницу — берём её состояние, на новую переходим с нынешним.
  watch(() => route.fullPath, () => {
    if (name in kept()) value.value = kept()[name] as T
    else keep()
  })
  return value
}
