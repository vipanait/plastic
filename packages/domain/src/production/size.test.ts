import { expect, it } from 'vitest'
import { compareSizes, parseSize, sizeCode } from './size.ts'

it.each([
  ['10x20', '10X20', '103', null],
  ['10Х20', '10X20', '103', null],
  ['10х20', '10X20', '103', null],
  ['10*20', '10X20', '103', null],
  [' 10  X 20 ', '10X20', '103', null],
  ['9X24X0,4', '9X24X0.4', '94', null],
  ['10X20X0.8', '10X20X0.8', '108', null],
  ['10X10X0.10', '10X10X0.1', '101', null],
  ['35X37  l', '35X37 L', '353', 'L'],
  ['10X30PP', '10X30 PP', '103', 'PP'],
  ['12X30X0.8 L', '12X30X0.8 L', '128', 'L'],
  ['10 x 20 x 0,8 l', '10X20X0.8 L', '108', 'L'],
])('«%s» → %s, код %s', (raw, name, code, mark) => {
  const size = parseSize(raw)
  expect(size).toMatchObject({ name, mark })
  expect(sizeCode(size)).toBe(code)
})

it.each(['', '10', '10X', 'AX20', '10X20X8', '10X20 M', '0X20', '10X0', '10X20X0.0', '10X20 L PP', '10X20 0.8', '10X20 0,8 L', '10X20 08', '1 0X20'])('«%s» — не размер', (raw) => {
  expect(() => parseSize(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_SIZE' }))
})

it('размеры идут по числам, а не по буквам', () => {
  const names = ['10X12', '6X15 L', '6X15', '6X15X0.8', '6X13', '6X15 PP']
  expect(names.map(parseSize).sort(compareSizes).map((size) => size.name)).toEqual(['6X13', '6X15', '6X15 L', '6X15 PP', '6X15X0.8', '10X12'])
})
