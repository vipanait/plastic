import { nextTick, type Ref, watch } from 'vue'

/** Когда закрылось последнее из окон, возвращает фокус туда, откуда их открыли. Vuetify сам делает это только для окон со своей кнопкой. */
export function returnFocus(...windows: Ref<boolean>[]) {
  let from: Element | null = null
  watch(() => windows.some((open) => open.value), async (open) => {
    if (open) {
      from = opener(document.activeElement)
      return
    }
    await nextTick()
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
  })
}

/** Пункт списка исчезнет вместе с меню, поэтому вместо него берём поле, которое это меню открыло. */
function opener(active: Element | null) {
  const menu = active?.closest('.v-menu')
  return menu ? document.querySelector(`input[aria-controls="${menu.id}"]`) : active
}
