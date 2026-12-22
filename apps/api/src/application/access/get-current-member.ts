import { ApplicationError } from './errors.ts'
import type { SignedIn } from './link-account.ts'
import { type MemberDto, toDto } from './member-dto.ts'
import type { UnitOfWork } from './ports.ts'

/** Роль и блокировка читаются из базы при каждом запросе, поэтому действуют сразу. */
export const getCurrentMember =
  (uow: UnitOfWork, link: (signedIn: SignedIn) => Promise<MemberDto>) =>
  async (signedIn: SignedIn): Promise<MemberDto> => {
    const known = await uow.run(({ members }) => members.findByAuthUserId(signedIn.authUserId))
    if (!known) return link(signedIn)
    if (known.state.status !== 'active') throw new ApplicationError('ACCESS_NOT_ALLOWED')
    return toDto(known)
  }
