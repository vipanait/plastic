import { Email, Member, type MemberRepository } from '@plastic/domain'
import { and, asc, eq, type SQL, sql } from 'drizzle-orm'
import type { Tx } from './client.ts'
import { members } from './schema.ts'

type Row = typeof members.$inferSelect

const toMember = (row: Row): Member =>
  Member.restore({
    id: row.id,
    email: Email.restore(row.email, row.emailNormalized),
    fullName: row.fullName,
    role: row.role,
    status: row.status,
    authUserId: row.authUserId,
    locale: row.locale,
    version: row.version,
    createdBy: row.createdBy,
  })

export function createMemberRepository(tx: Tx): MemberRepository {
  const findOne = async (where: SQL, lock = false): Promise<Member | null> => {
    const query = tx.select().from(members).where(where)
    const [row] = await (lock ? query.for('update') : query)
    return row ? toMember(row) : null
  }

  return {
    findById: (id, options) => findOne(eq(members.id, id), options?.lock),
    findByAuthUserId: (authUserId) => findOne(eq(members.authUserId, authUserId)),
    findByNormalizedEmail: (normalized, options) => findOne(eq(members.emailNormalized, normalized), options?.lock),

    async lockActiveAdmins() {
      const rows = await tx
        .select()
        .from(members)
        .where(and(eq(members.role, 'admin'), eq(members.status, 'active')))
        .orderBy(asc(members.id))
        .for('update')
      return rows.map(toMember)
    },

    async list() {
      const rows = await tx.select().from(members).orderBy(sql`lower(${members.fullName})`, asc(members.id))
      return rows.map(toMember)
    },

    async add(member) {
      const { email, ...state } = member.state
      const added = await tx
        .insert(members)
        .values({ ...state, email: email.value, emailNormalized: email.normalized })
        .onConflictDoNothing({ target: members.emailNormalized })
        .returning({ id: members.id })
      return added.length === 1 ? 'added' : 'email_taken'
    },

    async save(member, expectedVersion) {
      const { id, fullName, role, status } = member.state
      const saved = await tx
        .update(members)
        .set({ fullName, role, status, version: expectedVersion + 1, updatedAt: sql`now()` })
        .where(and(eq(members.id, id), eq(members.version, expectedVersion)))
        .returning({ id: members.id })
      return saved.length === 1 ? 'saved' : 'version_conflict'
    },

    async saveLink(member) {
      const { id, authUserId } = member.state
      await tx.update(members).set({ authUserId, updatedAt: sql`now()` }).where(eq(members.id, id))
    },

    async setLocale(id, locale) {
      await tx.update(members).set({ locale, updatedAt: sql`now()` }).where(eq(members.id, id))
    },
  }
}
