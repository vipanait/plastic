export const roles = ['worker', 'manager', 'admin'] as const
export type Role = (typeof roles)[number]

export const memberStatuses = ['active', 'blocked'] as const
export type MemberStatus = (typeof memberStatuses)[number]

export const locales = ['id', 'en'] as const
export type Locale = (typeof locales)[number]
