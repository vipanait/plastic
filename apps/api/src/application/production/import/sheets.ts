/** Вид листа. В файле рулонов листов два вида: roll — размеры, pp — сырьё и отходы (PRD-15). */
export const sheetKinds = ['lem', 'jenis', 'roll', 'pp'] as const
export type SheetKind = (typeof sheetKinds)[number]

/** Количества — целые сотые доли: так суммы точные. */
export interface SheetDay { in: number; out: number; /** Пусто, если ячейка остатка пустая. */ balance: number | null }
export interface SheetRow { row: number; name: string; /** Пусто — неизвестен, это не ноль. */ opening: number | null; days: Map<string, SheetDay>; /** Остаток на конец листа, если по дням его не ведут. */ closing?: number | null }
export interface Sheet {
  file: string
  title: string
  kind: SheetKind
  /** ГГГГ-ММ-ДД по возрастанию. */
  dates: string[]
  rows: SheetRow[]
  notes: string[]
  /** Числа, у которых было больше двух знаков после запятой. */
  rounded: string[]
  /** Числа, которые Excel превратил в даты, и числа текстом: как они прочитаны. */
  restored: string[]
  /** Колонки прошлого месяца, оставшиеся после последнего дня. Их движение уже должно быть на своём листе. */
  leftovers?: { cell: string; date: string; moves: { name: string; in: number; out: number }[] }[]
  /** Лист пересчёта склада SO: дат на нём нет, поэтому он не переносится. Сколько чисел на нём стоит. */
  countSheet?: number
}

/** Листы в разных файлах называются одинаково, поэтому место всегда указывается с файлом. */
export const place = ({ file, title }: Pick<Sheet, 'file' | 'title'>): string => `${file}: ${title}`

/** Файл нельзя перенести. Текст для человека, с листом и ячейкой. */
export class ImportProblem extends Error {
  constructor(problems: readonly string[]) {
    super(problems.join('\n'))
    this.name = 'ImportProblem'
  }
}
