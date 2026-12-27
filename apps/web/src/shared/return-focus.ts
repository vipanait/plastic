import { nextTick, type Ref, watch } from 'vue'

/** Когда закрылось последнее из окон, возвращает фокус туда, откуда их открыли. Vuetify сам делает это только для окон со своей кнопкой. */
export function returnFocus(...windows: Ref<boolean>[]) {
  let from: Element | null = null
  watch(() => windows.some((open) => open.value), async (open) => {
    if (open) {
      from = document.activeElement
      return
    }
    await nextTick()
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
  })
}
