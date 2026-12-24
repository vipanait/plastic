import { inject, type InjectionKey, readonly, ref } from 'vue'
import { ApiError, isAccessLost } from './api-client.ts'
import { errorKey } from './error-key.ts'

/** Короткое сообщение внизу экрана. Хранит ключ перевода, поэтому меняет язык вместе с сайтом. */
export function createNotice() {
  const current = ref<{ key: string; values: Record<string, string> } | null>(null)
  const show = (key: string, values: Record<string, string> = {}) => { current.value = { key, values } }
  return {
    current: readonly(current),
    show,
    /** О потере доступа не сообщает: для неё есть отдельный экран. */
    fail: (error: unknown) => { if (!(error instanceof ApiError && isAccessLost(error.code))) show(errorKey(error)) },
    close: () => { current.value = null },
  }
}
export const noticeKey: InjectionKey<ReturnType<typeof createNotice>> = Symbol('notice')
export const useNotice = () => inject(noticeKey)!
