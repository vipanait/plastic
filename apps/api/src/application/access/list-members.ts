import { type MemberDto, toDto } from './member-dto.ts'
import type { UnitOfWork } from './ports.ts'

export const listMembers = (uow: UnitOfWork) => async (): Promise<MemberDto[]> =>
  uow.run(async ({ members }) => (await members.list()).map(toDto))
