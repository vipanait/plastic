import { expect, it } from 'vitest'
import { addDays, checkDayOpen, factoryToday, firstOpenDay, isWorkDate } from './work-date.ts'

it('сегодня считается по поясу фабрики', () => {
  const evening = new Date('2026-03-10T17:30:00Z')
  expect(factoryToday(evening, 'Asia/Jakarta')).toBe('2026-03-11')
  expect(factoryToday(evening, 'UTC')).toBe('2026-03-10')
})

it('дни считаются через границы месяца и года', () => {
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
})

it.each([['2026-03-10', true], ['2026-02-30', false], ['2026-3-1', false], ['', false], ['2026-13-01', false], ['2026-03-10T00:00', false]])('дата «%s»: %s', (raw, expected) => {
  expect(isWorkDate(raw)).toBe(expected)
})

it.each([
  ['2026-03-10', true, null],
  ['2026-03-04', true, null],
  ['2026-03-03', true, 'DAY_CLOSED'],
  ['2026-03-11', true, 'DATE_IN_FUTURE'],
  ['2020-01-01', false, null],
  ['2026-03-11', false, 'DATE_IN_FUTURE'],
])('сегодня 2026-03-10, день %s, семь дней: %s → %s', (date, limited, code) => {
  const check = () => checkDayOpen(date, '2026-03-10', limited)
  if (code) expect(check).toThrowError(expect.objectContaining({ code }))
  else expect(check).not.toThrow()
})

it('первый открытый день', () => {
  expect(firstOpenDay('2026-03-10', true)).toBe('2026-03-04')
  expect(firstOpenDay('2026-03-10', false)).toBeNull()
})
