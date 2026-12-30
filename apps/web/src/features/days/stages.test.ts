import { expect, it } from 'vitest'
import { stages } from '../../../test/days.ts'
import { closedCount, dayToFinish, nextStage } from './stages.ts'

it('следующий незаконченный этап: сначала дальше по порядку, потом с начала; свой не предлагается', () => {
  expect(nextStage(stages({ roll: 'done' }), 'roll')).toBe('sablon')
  expect(nextStage(stages({ sablon: 'none' }), 'roll')).toBe('lem')
  expect(nextStage(stages({ goods: 'done', roll: 'started' }), 'goods')).toBe('roll')
  expect(nextStage(stages({ roll: 'done', sablon: 'none', raw: 'done', goods: 'done' }), 'lem')).toBeNull()
  expect(closedCount(stages({ roll: 'done', sablon: 'none', lem: 'started' }))).toBe(2)
})

it('начинать с самого раннего незаконченного дня, сегодняшний — последним', () => {
  const pick = (...list: ('full' | 'partial' | 'empty')[]) => { const days = list.map((status, n) => ({ status, n })); return dayToFinish(days)?.n }
  expect([pick('full', 'partial', 'empty', 'empty'), pick('full', 'full', 'empty'), pick('full', 'full', 'full'), pick()]).toEqual([1, 2, 2, undefined])
})
