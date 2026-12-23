import { expect, it } from 'vitest'
import cases from '../../test-data/balance.json' with { type: 'json' }
import { balanceAt } from './balance.ts'

it.each(cases)('$name', ({ date, counts, movements, expected }) => {
  expect(balanceAt(date, counts, movements).toString()).toBe(expected)
})
