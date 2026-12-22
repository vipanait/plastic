import { expect, it } from 'vitest'
import { Email } from './email.ts'
import { Member } from './member.ts'

const member = () =>
  Member.create({ id: 'm1', email: Email.parse('budi@example.com'), fullName: ' Budi Santoso ', role: 'worker', createdBy: 'a1' })
const code = (value: string) => expect.objectContaining({ code: value })

it('новый человек активен, не привязан, версия 1', () => {
  expect(member().state).toMatchObject({
    id: 'm1', fullName: 'Budi Santoso', role: 'worker', createdBy: 'a1',
    status: 'active', authUserId: null, locale: null, version: 1,
  })
})

it('имя обрезается по краям', () => {
  const m = member()
  m.rename('  Budi  ')
  expect(m.state.fullName).toBe('Budi')
})

it.each(['', '   ', 'a'.repeat(121)])('отклоняет имя «%s»', (name) => {
  const m = member()
  expect(() => m.rename(name)).toThrowError(code('INVALID_NAME'))
  expect(m.state.fullName).toBe('Budi Santoso')
})

it('принимает имя из 120 символов', () => {
  const m = member()
  m.rename('a'.repeat(120))
  expect(m.state.fullName).toHaveLength(120)
})

it('создать человека без имени нельзя', () => {
  expect(() => Member.create({ id: 'm1', email: Email.parse('b@example.com'), fullName: ' ', role: 'worker', createdBy: null }))
    .toThrowError(code('INVALID_NAME'))
})

it('меняет роль, блокирует и разблокирует', () => {
  const m = member()
  m.changeRole('manager')
  m.block()
  expect(m.state).toMatchObject({ role: 'manager', status: 'blocked' })
  m.unblock()
  expect(m.state.status).toBe('active')
})

it('повторная привязка того же аккаунта допустима, другого — нет', () => {
  const m = member()
  m.linkAccount('u1')
  m.linkAccount('u1')
  expect(() => m.linkAccount('u2')).toThrowError(code('ALREADY_LINKED'))
  expect(m.state.authUserId).toBe('u1')
})
