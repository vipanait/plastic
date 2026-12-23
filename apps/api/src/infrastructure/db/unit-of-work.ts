import type { AuditLog, UnitOfWork } from '../../application/access/ports.ts'
import { writeAudit } from './audit-log.ts'
import type { Db, Tx } from './client.ts'
import { createMemberRepository } from './member-repository.ts'

const createAuditLog = (tx: Tx): AuditLog => ({ record: (entry) => writeAudit(tx, { ...entry, entity: 'member' }) })

export const createUnitOfWork = (db: Db): UnitOfWork => ({
  run: (work) => db.transaction((tx) => work({ members: createMemberRepository(tx), audit: createAuditLog(tx) })),
})
