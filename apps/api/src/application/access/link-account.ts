import { AccessError, Email } from '@plastic/domain'
import { ApplicationError } from './errors.ts'
import { type MemberDto, toDto } from './member-dto.ts'
import type { IdentityProvider, UnitOfWork } from './ports.ts'

export interface SignedIn {
  authUserId: string
  accessToken: string
}

/** Первый вход: связывает запись из списка с аккаунтом, email которого подтвердил Google. */
export const linkAccount =
  (uow: UnitOfWork, identityProvider: IdentityProvider) =>
  async ({ authUserId, accessToken }: SignedIn): Promise<MemberDto> => {
    const identity = await identityProvider.getGoogleIdentity(accessToken)
    if (!identity || identity.authUserId !== authUserId) throw new ApplicationError('ACCESS_NOT_ALLOWED')
    try {
      const email = Email.parse(identity.email)
      return await uow.run(async ({ members, audit }) => {
        const member = await members.findByNormalizedEmail(email.normalized, { lock: true })
        if (!member || member.state.status !== 'active') throw new ApplicationError('ACCESS_NOT_ALLOWED')
        // Параллельный первый запрос уже всё сделал.
        if (member.state.authUserId === authUserId) return toDto(member)
        member.linkAccount(authUserId)
        await members.saveLink(member)
        await audit.record({
          actor: { kind: 'member', id: member.state.id },
          action: 'member.linked',
          entityId: member.state.id,
          before: { linked: false },
          after: { linked: true },
        })
        return toDto(member)
      })
    } catch (error) {
      // Некорректный email или запись уже связана с другим аккаунтом.
      if (error instanceof AccessError) throw new ApplicationError('ACCESS_NOT_ALLOWED')
      throw error
    }
  }
