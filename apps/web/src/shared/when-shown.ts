import { onBeforeUnmount } from 'vue'

/** Вызывает работу, когда человек возвращается к открытой вкладке. */
export function whenShown(run: () => unknown): void {
  const check = () => { if (document.visibilityState === 'visible') run() }
  document.addEventListener('visibilitychange', check)
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', check))
}
