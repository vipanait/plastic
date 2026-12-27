import { expect, it } from 'vitest'
import { viewParams, viewQuery } from './report-view.ts'

it('без параметров — обзор, и в адрес ничего не добавляется', () => {
  expect(viewQuery({ period: 'week', date: '2026-03-08' })).toMatchObject({ view: 'overview', mode: 'total' })
  expect(viewParams(viewQuery({}))).toEqual({})
})

it('состояние из адреса возвращается в адрес', () => {
  const query = { view: 'tables', mode: 'days', section: 'lem', product: '00000000-0000-4000-8000-000000000001', month: '2026-02', measure: 'closing', q: '10x20' }
  expect(viewParams(viewQuery(query))).toEqual(query)
})

it('неизвестные значения отбрасываются, остальное остаётся', () => {
  expect(viewParams(viewQuery({ view: 'x', mode: ['days'], section: '<b>', product: '1', month: '2026-13', measure: 'x', top: '7', codes: 'x' }))).toEqual({})
  expect(viewParams(viewQuery({ view: 'tables', section: 'sales', top: '10', codes: 'zero' }))).toEqual({ view: 'tables', section: 'sales', top: '10', codes: 'zero' })
})

it('расшифровка числа и масштаб графика', () => {
  const query = { view: 'tables', detail: 'sold', group: 'lem', step: 'week', compare: 'year', reason: 'PP_PACK_EDITED' }
  expect(viewParams(viewQuery(query))).toEqual(query)
  expect(viewParams(viewQuery({ detail: 'loss', step: 'month', compare: 'none' }))).toEqual({})
})

it('в режиме по дням section — часть таблицы, в итогах — раскрытая таблица', () => {
  expect(viewQuery({ view: 'tables', mode: 'days', section: 'sales' }).section).toBeUndefined()
  expect(viewQuery({ view: 'tables', section: 'jenis' }).section).toBeUndefined()
})
