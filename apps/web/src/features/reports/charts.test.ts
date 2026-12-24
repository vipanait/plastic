import { expect, it } from 'vitest'
import { partLabel, wrapLabel } from './charts.ts'

it('подпись отрезка: день, семь дней, месяц', () => {
  expect(partLabel({ from: '2026-12-24', to: '2026-12-24' }, 'day', 'id')).toBe('24 Des')
  expect(partLabel({ from: '2026-12-01', to: '2026-12-07' }, 'week', 'id')).toMatch(/^1\s?–\s?7 Des$/)
  expect(partLabel({ from: '2026-12-01', to: '2026-12-24' }, 'month', 'en')).toBe('Dec 2026')
})

it('длинное название делится по словам', () => {
  expect(wrapLabel('BIJI PPY: 5 hari')).toEqual(['BIJI PPY: 5 hari'])
  expect(wrapLabel('PUTIH LURUS UNTUK BENDING')).toEqual(['PUTIH LURUS UNTUK', 'BENDING'])
  expect(wrapLabel('SATUKATAYANGSANGATPANJANG 5')).toEqual(['SATUKATAYANGSANGATPANJANG', '5'])
})
