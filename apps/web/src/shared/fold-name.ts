/** Приводит название или запрос к виду для поиска: «10х20», «10 * 20» и «10X20» — одно и то же (PRD-9). */
export const foldName = (text: string): string => text.toUpperCase().replace(/[Х*×]/g, 'X').replace(/,/g, '.').replace(/\s+/g, '')
