import type { Actor } from '../../application/access/ports.ts'
import type { Tx } from './client.ts'
import { auditLog } from './schema.ts'

export interface AuditEntry { actor: Actor; action: string; entity: string; entityId: string; before: object | null; after: object }

export async function writeAudit(tx: Tx, { actor, ...entry }: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({ ...entry, actorKind: actor.kind, actorId: actor.kind === 'member' ? actor.id : null })
}
