import { ref, watch } from 'vue'
import { useReportView } from './report-view.ts'

/** Строка поиска, записанная в адресе страницы. */
export function useSearch() {
  const { view, adjust } = useReportView()
  const text = ref(view.value.q)
  watch(text, (value) => { if (value !== view.value.q) void adjust({ q: value }) })
  // «Назад» и ссылки возвращают прежний запрос.
  watch(() => view.value.q, (q) => { text.value = q })
  return text
}
