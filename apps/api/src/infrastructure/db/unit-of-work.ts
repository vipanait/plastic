import type { AuditLog, UnitOfWork } from '../../application/access/ports.ts'
import type { Db, Tx } from './client.ts'
import { createMemberRepository } from './member-repository.ts'
import { auditLog } from './schema.ts'

const createAuditLog = (tx: Tx): AuditLog => ({
  async record({ actor, action, entityId, before, after }) {
    await tx.insert(auditLog).values({
      actorKind: actor.kind,
      actorId: actor.kind === 'member' ? actor.id : null,
      action,
      entity: 'member',
      entityId,
      before,
      after,
    })
  },
})

export const createUnitOfWork = (db: Db): UnitOfWork => ({
  run: (work) => db.transaction((tx) => work({ members: createMemberRepository(tx), audit: createAuditLog(tx) })),
})
