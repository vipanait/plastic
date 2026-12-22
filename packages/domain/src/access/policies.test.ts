import { expect, it } from 'vitest'
import { ensureAdminRemains, ensureNotSelf } from './policies.ts'

const code = (value: string) => expect.objectContaining({ code: value })

it('себя менять нельзя, другого можно', () => {
  expect(() => ensureNotSelf('a', 'a')).toThrowError(code('CANNOT_CHANGE_SELF'))
  expect(() => ensureNotSelf('a', 'b')).not.toThrow()
})

it('последнего администратора убрать нельзя', () => {
  expect(() => ensureAdminRemains(['a'], 'a')).toThrowError(code('LAST_ADMIN'))
})

it('одного из двух администраторов убрать можно', () => {
  expect(() => ensureAdminRemains(['a', 'b'], 'a')).not.toThrow()
})

it('уход человека без прав администратора не проверяется', () => {
  expect(() => ensureAdminRemains(['a'], 'worker')).not.toThrow()
})
