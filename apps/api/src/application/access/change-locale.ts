import type { Locale } from '@plastic/domain'
import { ApplicationError } from './errors.ts'
import { type MemberDto, toDto } from './member-dto.ts'
import type { UnitOfWork } from './ports.ts'

export const changeLocale =
  (uow: UnitOfWork) =>
  async (memberId: string, locale: Locale): Promise<MemberDto> =>
    uow.run(async ({ members }) => {
      await members.setLocale(memberId, locale)
      const member = await members.findById(memberId)
      if (!member) throw new ApplicationError('MEMBER_NOT_FOUND')
      return toDto(member)
    })
