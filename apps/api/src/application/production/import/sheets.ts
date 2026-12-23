/** Jenis Barang или Mesin Lem. */
export type SheetKind = 'jenis' | 'lem'

/** Количества — целые сотые доли: так суммы точные. */
export interface SheetDay { in: number; out: number; /** Пусто, если ячейка остатка пустая. */ balance: number | null }
export interface SheetRow { row: number; name: string; opening: number; days: Map<string, SheetDay> }
export interface Sheet {
  file: string
  title: string
  kind: SheetKind
  /** ГГГГ-ММ-ДД по возрастанию. */
  dates: string[]
  rows: SheetRow[]
  notes: string[]
}

/** Файл нельзя перенести. Текст для человека, с листом и ячейкой. */
export class ImportProblem extends Error {
  constructor(problems: readonly string[]) {
    super(problems.join('\n'))
    this.name = 'ImportProblem'
  }
}
