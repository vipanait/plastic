import type { Column } from '@plastic/domain'

export type DayIssueCode =
  | 'VERSION_CONFLICT' | 'PRODUCT_NOT_FOUND' | 'PRODUCT_HIDDEN' | 'INVALID_QUANTITY' | 'INVALID_PARTS' | 'NOT_ENOUGH_STOCK' | 'UNUSUALLY_LARGE' | 'UNUSUAL_COLUMN'

export interface DayIssue {
  productId: string
  code: DayIssueCode
  column?: Column
  /** Первый день, где остаток станет меньше нуля. */
  date?: string
}

/** День не сохранён. Названы все позиции с этой причиной, а не первая найденная. */
export class DayRejected extends Error {
  readonly code: Exclude<DayIssueCode, 'UNUSUALLY_LARGE' | 'UNUSUAL_COLUMN'> | 'CONFIRMATION_REQUIRED'
  readonly items: DayIssue[]

  constructor(code: DayRejected['code'], items: DayIssue[]) {
    super(code)
    this.name = 'DayRejected'
    this.code = code
    this.items = items
  }
}
