import { expect, it } from 'vitest'
import { parseQuantity, toQuantity } from './quantity.ts'

it.each([
  ['36,3', '36.3'],
  ['36.3', '36.3'],
  ['36.30', '36.3'],
  ['1.500', '1500'],
  ['1,500', '1500'],
  ['1.234,5', '1234.5'],
  ['1,234.5', '1234.5'],
  ['1.234.567', '1234567'],
  [' 25 ', '25'],
  ['007', '7'],
  ['0', '0'],
  ['0,5', '0.5'],
])('«%s» читается как %s', (raw, expected) => {
  expect(parseQuantity(raw)).toBe(expected)
})

it.each(['', ' ', '-1', '0.125', '1.2345', '1234.567', '1,2,3', '1.500,', 'abc', '1e3', '99999999999', '1.234.5'])('«%s» — не количество', (raw) => {
  expect(() => parseQuantity(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_QUANTITY' }))
})

it.each([['36.30', '36.3'], ['1500', '1500'], ['0.00', '0'], ['9999999999.99', '9999999999.99']])('запись API «%s» → %s', (raw, expected) => {
  expect(toQuantity(raw)).toBe(expected)
})

it.each(['', '1,5', '1.500', '-1', ' 1', '1e3', '10000000000'])('запись API «%s» не подходит', (raw) => {
  expect(() => toQuantity(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_QUANTITY' }))
})
