import type { DayStage, DayStages, StageInfo, WorkDay } from '@plastic/contracts'
import { dayStages, isClosed } from '@plastic/domain'

const empty: StageInfo = { status: 'empty', filled: 0, marked_at: null, marked_by: null }
export const noStages: DayStages = { roll: empty, sablon: empty, lem: empty, raw: empty, goods: empty }

export const closedCount = (stages: DayStages): number => dayStages.filter((stage) => isClosed(stages[stage].status)).length

/** Следующий незаконченный этап по порядку производства, после последнего — снова с первого. */
export function nextStage(stages: DayStages, after: DayStage): DayStage | null {
  const place = dayStages.indexOf(after)
  return [...dayStages.slice(place + 1), ...dayStages.slice(0, place)].find((stage) => !isClosed(stages[stage].status)) ?? null
}

/** День, с которого стоит начать: самый ранний незаконченный, а если таких нет — сегодняшний. Дни идут от старых к новым, последний — сегодня. */
export const dayToFinish = <T extends Pick<WorkDay, 'status'>>(days: readonly T[]): T | undefined =>
  days.slice(0, -1).find((day) => day.status !== 'full') ?? days.at(-1)
