import { z } from 'zod'

export const roleSchema = z.enum(['worker', 'manager', 'admin'])
export const memberStatusSchema = z.enum(['active', 'blocked'])
export const localeSchema = z.enum(['id', 'en'])

export const memberSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  full_name: z.string(),
  role: roleSchema,
  status: memberStatusSchema,
  has_signed_in: z.boolean(),
  version: z.int(),
})
export const memberListSchema = z.object({ members: z.array(memberSchema) })

export const meSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  full_name: z.string(),
  role: roleSchema,
  locale: localeSchema.nullable(),
})

// Только формат. Правила email и имени живут в домене и возвращают свои коды.
export const addMemberSchema = z.strictObject({ email: z.string(), full_name: z.string(), role: roleSchema })

export const updateMemberSchema = z
  .strictObject({
    version: z.int().positive(),
    role: roleSchema.optional(),
    status: memberStatusSchema.optional(),
    full_name: z.string().optional(),
  })
  .refine((body) => body.role !== undefined || body.status !== undefined || body.full_name !== undefined, {
    message: 'Нужно хотя бы одно поле, кроме version',
  })

export const changeLocaleSchema = z.strictObject({ locale: localeSchema })

export type Role = z.infer<typeof roleSchema>
export type MemberStatus = z.infer<typeof memberStatusSchema>
export type Locale = z.infer<typeof localeSchema>
export type Member = z.infer<typeof memberSchema>
export type Me = z.infer<typeof meSchema>
export type AddMember = z.infer<typeof addMemberSchema>
export type UpdateMember = z.infer<typeof updateMemberSchema>
