import { Email, Member, type Role } from '@plastic/domain'
import { ApplicationError } from './errors.ts'
import { type MemberDto, toAudit, toDto } from './member-dto.ts'
import type { Actor, UnitOfWork } from './ports.ts'

export const addMember =
  (uow: UnitOfWork) =>
  async (actor: Actor, input: { email: string; fullName: string; role: Role }): Promise<MemberDto> => {
    const member = Member.create({
      id: crypto.randomUUID(),
      email: Email.parse(input.email),
      fullName: input.fullName,
      role: input.role,
      createdBy: actor.kind === 'member' ? actor.id : null,
    })
    return uow.run(async ({ members, audit }) => {
      if ((await members.add(member)) === 'email_taken') throw new ApplicationError('EMAIL_ALREADY_EXISTS')
      await audit.record({
        actor,
        action: 'member.added',
        entityId: member.state.id,
        before: null,
        after: { email: member.state.email.value, ...toAudit(member) },
      })
      return toDto(member)
    })
  }
