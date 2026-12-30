import type { ProductDetails } from './product.ts'

/** Этапы дня в порядке производства: у каждого свой человек (PRD-16). */
export const dayStages = ['roll', 'sablon', 'lem', 'raw', 'goods'] as const
export type DayStage = (typeof dayStages)[number]

/** Отметка человека: внёс всё или работы не было. */
export const stageMarks = ['done', 'none'] as const
export type StageMark = (typeof stageMarks)[number]
export type StageStatus = StageMark | 'started' | 'empty'

/** Готовые рулоны с печатью — работа машины sablon. BS двух машин вносят вместе с их работой, поэтому эти две позиции узнаём по названию. То же правило в SQL: dayStage в product-repository. */
export function stageOf({ kind, line, name }: Pick<ProductDetails, 'kind' | 'line' | 'name'>): DayStage {
  if (kind === 'lem') return 'lem'
  if (kind === 'finished' && line === 'pp') return 'sablon'
  if (kind === 'waste' && line === 'pp') {
    const known = name.toUpperCase()
    if (known === 'BS PP LEM') return 'lem'
    if (known === 'BS PP SABLON') return 'sablon'
  }
  if (kind === 'roll' || line === 'pp') return 'roll'
  return kind === 'raw' || kind === 'semi' ? 'raw' : 'goods'
}

export interface StageProgress { filled: number; mark: StageMark | null }

/** Числа, внесённые после «Работы не было», отменяют эту отметку. */
export const stageStatus = ({ filled, mark }: StageProgress): StageStatus =>
  (mark === 'done' ? 'done' : filled > 0 ? 'started' : mark ?? 'empty')
export const isClosed = (status: StageStatus): boolean => status === 'done' || status === 'none'
