import { addMember } from '../../src/application/access/add-member.ts'
import { changeLocale } from '../../src/application/access/change-locale.ts'
import { getCurrentMember } from '../../src/application/access/get-current-member.ts'
import { linkAccount } from '../../src/application/access/link-account.ts'
import { listMembers } from '../../src/application/access/list-members.ts'
import type { IdentityProvider, UnitOfWork } from '../../src/application/access/ports.ts'
import { updateMember } from '../../src/application/access/update-member.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { createUnitOfWork } from '../../src/infrastructure/db/unit-of-work.ts'
import { admin, apiUrl } from '../db/helpers.ts'

/** Два отдельных соединения: на одном запросы встали бы в очередь, и гонки не было бы. */
const first = createDb(apiUrl)
const second = createDb(apiUrl)
export const uow = createUnitOfWork(first)
export const otherUow = createUnitOfWork(second)

export const closeAll = () => Promise.all([first.$client.end(), second.$client.end(), admin.end()])

export const system = { kind: 'system' } as const
export const by = (id: string) => ({ kind: 'member', id }) as const

export const identityOf = (identity: { authUserId: string; email: string } | null): IdentityProvider => ({
  getGoogleIdentity: async () => identity,
})

/** Сценарий входа так, как его собирает приложение. */
export const signIn = (identity: IdentityProvider, unit = uow) => getCurrentMember(unit, linkAccount(unit, identity))

export const scenarios = (unit = uow) => ({
  add: addMember(unit),
  update: updateMember(unit),
  list: listMembers(unit),
  changeLocale: changeLocale(unit),
})

export interface AuditRow {
  actor_kind: string
  actor_id: string | null
  action: string
  entity: string
  entity_id: string
  before: Record<string, unknown> | null
  after: Record<string, unknown>
}

export const auditRows = async (): Promise<AuditRow[]> => [
  ...(await admin<AuditRow[]>`select actor_kind, actor_id, action, entity, entity_id, before, after from app.audit_log order by id`),
]

export const memberRow = async (id: string) => {
  const [row] = await admin`select role, status, full_name, version, auth_user_id, locale from app.members where id = ${id}`
  return row
}

export const code = (value: string) => ({ code: value })

/**
 * Сводит две транзакции в одной точке: после чтения `method` каждая ждёт вторую, но не дольше 300 мс.
 * Без блокировки строк обе прочитают старые данные и продолжат; с блокировкой вторая остановится в базе.
 */
export function racing(method: 'lockActiveAdmins' | 'findByNormalizedEmail'): [UnitOfWork, UnitOfWork] {
  let arrived = 0
  let release = () => {}
  const both = new Promise<void>((resolve) => { release = resolve })
  const meet = async () => {
    if (++arrived === 2) release()
    await Promise.race([both, new Promise((resolve) => setTimeout(resolve, 300))])
  }
  const wrap = (unit: UnitOfWork): UnitOfWork => ({
    run: (work) =>
      unit.run((tx) => {
        const original = tx.members[method] as (...args: unknown[]) => Promise<unknown>
        const members = { ...tx.members, [method]: async (...args: unknown[]) => {
          const result = await original(...args)
          await meet()
          return result
        } }
        return work({ ...tx, members })
      }),
  })
  return [wrap(uow), wrap(otherUow)]
}
