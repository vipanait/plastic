import { expect, it } from 'vitest'
import { stageOf, stageStatus } from './day-stage.ts'

it('этап позиции: BS машин — в этапе своей машины, остальной BS — у рулонов', () => {
  const waste = (name: string) => stageOf({ kind: 'waste', line: 'pp', name })
  expect(['BS PP LEM', 'Bs Pp Sablon', 'BS PP BLOW', 'BS PE PACK'].map(waste)).toEqual(['lem', 'sablon', 'roll', 'roll'])
  const other = (kind: 'lem' | 'raw' | 'semi' | 'finished' | 'waste' | 'roll', line: 'pp' | 'pop_ice' | null = null) => stageOf({ kind, line, name: 'BS PP LEM' })
  expect([other('lem'), other('roll'), other('raw', 'pp'), other('finished', 'pp'), other('raw'), other('semi'), other('finished'), other('finished', 'pop_ice'), other('waste')])
    .toEqual(['lem', 'roll', 'roll', 'sablon', 'raw', 'raw', 'goods', 'goods', 'goods'])
})

it('статус этапа: внесённые числа отменяют «работы не было», но не «готово»', () => {
  expect([stageStatus({ filled: 0, mark: null }), stageStatus({ filled: 2, mark: null }), stageStatus({ filled: 0, mark: 'none' }), stageStatus({ filled: 2, mark: 'none' }), stageStatus({ filled: 2, mark: 'done' })])
    .toEqual(['empty', 'started', 'none', 'started', 'done'])
})
