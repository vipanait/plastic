/** Отдаёт браузеру готовый файл. */
export function saveFile(name: string, content: ArrayBuffer, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Safari начинает скачивание не сразу.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
