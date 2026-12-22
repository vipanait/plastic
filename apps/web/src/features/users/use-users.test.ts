import type { Member } from '@plastic/contracts'
import { expect, it, vi } from 'vitest'
import { ApiError } from '../../shared/api-client.ts'
import { displayStatus, useUsers } from './use-users.ts'

const member = (full_name: string, email: string, role: Member['role'] = 'worker'): Member => ({
  id: email, email, full_name, role, status: 'active', has_signed_in: true, version: 1,
})
const budi = member('Budi Santoso', 'budi@example.com')
const siti = member('Siti Rahayu', 'SITI@example.com', 'manager')

function setup() {
  const api = {
    listMembers: vi.fn(async () => [budi, siti]),
    addMember: vi.fn(async () => member('Agus', 'agus@example.com')),
    updateMember: vi.fn(async () => ({ ...budi, role: 'admin' as const, version: 2 })),
  }
  return { api, users: useUsers(api) }
}

it.each([
  ['blocked', true, 'blocked'],
  ['blocked', false, 'blocked'],
  ['active', false, 'invited'],
  ['active', true, 'active'],
] as const)('статус %s, вход был: %s → %s', (status, has_signed_in, expected) => {
  expect(displayStatus({ ...budi, status, has_signed_in })).toBe(expected)
})

it('поиск по имени и email без учёта регистра и пробелов, вместе с фильтром роли', async () => {
  const { users } = setup()
  await users.load()
  const found = (query: string, role: Member['role'] | null = null) => {
    users.query.value = query
    users.roleFilter.value = role
    return users.filtered.value.map((item) => item.full_name)
  }
  expect(found('')).toEqual(['Budi Santoso', 'Siti Rahayu'])
  expect(found('  BUDI ')).toEqual(['Budi Santoso'])
  expect(found('siti@')).toEqual(['Siti Rahayu'])
  expect(found('example', 'manager')).toEqual(['Siti Rahayu'])
  expect(found('budi', 'manager')).toEqual([])
})

it('добавленный и изменённый люди сразу видны в списке по алфавиту', async () => {
  const { users } = setup()
  await users.load()
  expect(await users.add({ email: 'agus@example.com', full_name: 'Agus', role: 'worker' })).toBe(true)
  expect(await users.update(budi, { role: 'admin' })).toBe(true)
  expect(users.members.value.map((item) => [item.full_name, item.role])).toEqual([
    ['Agus', 'worker'], ['Budi Santoso', 'admin'], ['Siti Rahayu', 'manager'],
  ])
})

it('пока идёт запрос, второй не отправляется', async () => {
  const { api, users } = setup()
  const body = { email: 'agus@example.com', full_name: 'Agus', role: 'worker' } as const
  expect(await Promise.all([users.add(body), users.add(body), users.update(budi, { role: 'admin' })])).toEqual([true, false, false])
  expect(api.addMember).toHaveBeenCalledTimes(1)
  expect(api.updateMember).not.toHaveBeenCalled()
  expect(users.busy.value).toBe(false)
})

it.each(['VERSION_CONFLICT', 'MEMBER_NOT_FOUND'] as const)('%s: список перечитан, ошибка передана дальше', async (code) => {
  const { api, users } = setup()
  api.updateMember.mockRejectedValue(new ApiError(code, 409))
  await expect(users.update(budi, { role: 'admin' })).rejects.toMatchObject({ code })
  expect(api.listMembers).toHaveBeenCalledTimes(1)
  expect(users.busy.value).toBe(false)
})

it('список не загрузился: ошибка, после повтора её нет', async () => {
  const { api, users } = setup()
  api.listMembers.mockRejectedValueOnce(new ApiError('NETWORK', 0))
  await users.load()
  expect(users.error.value).toBe('error.NETWORK')
  await users.load()
  expect(users.error.value).toBeNull()
  expect(users.members.value).toHaveLength(2)
})
