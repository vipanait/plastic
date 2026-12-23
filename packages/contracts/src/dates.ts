import { z } from 'zod'

/** Раньше фабрика дней не ведёт, а год 0000 база не принимает. */
export const requestedDate = z.iso.date().refine((date) => date >= '2000-01-01')

/** Сколько дней в периоде вместе с обоими краями. */
export const periodDays = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
