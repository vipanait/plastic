/** Jenis Barang или Mesin Lem. */
export type SheetKind = 'jenis' | 'lem'

/** Количества — целые сотые доли: так суммы точные. */
export interface SheetDay { in: number; out: number; /** Пусто, если ячейка остатка пустая. */ balance: number | null }
export interface SheetRow { row: number; name: string; /** Пусто — неизвестен, это не ноль. */ opening: number | null; days: Map<string, SheetDay> }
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
}

/** Листы в обоих файлах называются одинаково, поэтому место всегда указывается с файлом. */
export const place = ({ file, title }: Pick<Sheet, 'file' | 'title'>): string => `${file}: ${title}`

/** Файл нельзя перенести. Текст для человека, с листом и ячейкой. */
export class ImportProblem extends Error {
  constructor(problems: readonly string[]) {
    super(problems.join('\n'))
    this.name = 'ImportProblem'
  }
}
