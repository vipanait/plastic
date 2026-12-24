import { ensureAdminRemains, ensureNotSelf, type MemberStatus, type Role } from '@plastic/domain'
import { ApplicationError } from './errors.ts'
import { type MemberDto, toAudit, toDto } from './member-dto.ts'
import type { UnitOfWork } from './ports.ts'

export interface UpdateMemberInput {
  id: string
  version: number
  role?: Role | undefined
  status?: MemberStatus | undefined
  fullName?: string | undefined
}

export const updateMember =
  (uow: UnitOfWork) =>
  async (actorId: string, input: UpdateMemberInput): Promise<MemberDto> =>
    uow.run(async ({ members, audit }) => {
      // Права автора проверяем уже под блокировкой: другой администратор мог отобрать их секунду назад.
      const adminIds = (await members.lockActiveAdmins()).map((admin) => admin.state.id)
      if (!adminIds.includes(actorId)) throw new ApplicationError('FORBIDDEN')

      const member = await members.findById(input.id, { lock: true })
      if (!member) throw new ApplicationError('MEMBER_NOT_FOUND')
      if (member.state.version !== input.version) throw new ApplicationError('VERSION_CONFLICT')

      const before = toAudit(member)
      const nameBefore = member.state.fullName
      const roleChanges = input.role !== undefined && input.role !== member.state.role
      const statusChanges = input.status !== undefined && input.status !== member.state.status
      if (roleChanges || statusChanges) {
        ensureNotSelf(actorId, input.id)
        if (roleChanges || input.status === 'blocked') ensureAdminRemains(adminIds, input.id)
      }

      if (input.role !== undefined) member.changeRole(input.role)
      if (input.status === 'blocked') member.block()
      if (input.status === 'active') member.unblock()
      if (input.fullName !== undefined) member.rename(input.fullName)

      // Нажали «Сохранить», ничего не изменив: новой версии и записи в журнале не нужно.
      if (!roleChanges && !statusChanges && member.state.fullName === nameBefore) return toDto(member)

      if ((await members.save(member, input.version)) === 'version_conflict') throw new ApplicationError('VERSION_CONFLICT')
      await audit.record({
        actor: { kind: 'member', id: actorId },
        action: 'member.updated',
        entityId: input.id,
        before,
        after: toAudit(member),
      })
      return { ...toDto(member), version: input.version + 1 }
    })
