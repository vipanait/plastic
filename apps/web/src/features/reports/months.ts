import { addDays } from '@plastic/domain'

/** Месяц в виде ГГГГ-ММ. */
export const monthOf = (date: string): string => date.slice(0, 7)
export const isMonth = (text: string): boolean => /^20\d{2}-(0[1-9]|1[0-2])$/.test(text)

export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Весь месяц, но не позже сегодняшнего дня. */
export function monthPeriod(month: string, today: string): { from: string; to: string } {
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1)
  return { from: `${month}-01`, to: last > today ? today : last }
}

/** Делит период на части по месяцам: у каждой свой лист в файле. */
export function splitByMonths(from: string, to: string): { month: string; from: string; to: string }[] {
  const parts = []
  for (let month = monthOf(from); month <= monthOf(to); month = shiftMonth(month, 1)) {
    const whole = monthPeriod(month, to)
    parts.push({ month, from: whole.from < from ? from : whole.from, to: whole.to })
  }
  return parts
}

export function datesBetween(from: string, to: string): string[] {
  const dates = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}
