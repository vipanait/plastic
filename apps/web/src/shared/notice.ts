import { inject, type InjectionKey, readonly, ref } from 'vue'

/** Короткое сообщение внизу экрана. Хранит ключ перевода, поэтому меняет язык вместе с сайтом. */
export function createNotice() {
  const current = ref<{ key: string } | null>(null)
  return {
    current: readonly(current),
    show: (key: string) => { current.value = { key } },
    close: () => { current.value = null },
  }
}
export const noticeKey: InjectionKey<ReturnType<typeof createNotice>> = Symbol('notice')
export const useNotice = () => inject(noticeKey)!
