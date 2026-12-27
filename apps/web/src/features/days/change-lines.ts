import type { DayAmounts } from '@plastic/contracts'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'

const fields = [['in', 'dayForm.in'], ['returned', 'dayForm.returned'], ['out', 'dayForm.out'], ['out_other', 'dayForm.outOther']] as const

/** Что изменилось в позиции за одно сохранение дня: «Keluar: 8 → 80». Одинаково в истории и в списке для проверки. */
export function useChangeLines() {
  const { t } = useI18n()
  const format = useQuantity()
  return ({ before, after }: { before: DayAmounts; after: DayAmounts }, show: (qty: string) => string = format): string[] => {
    const numbers = fields.filter(([field]) => before[field] !== after[field]).map(([field, label]) => `${t(label)}: ${format(before[field])} → ${show(after[field])}`)
    const reason = after.out_reason && after.out_reason !== before.out_reason ? [`${t('dayForm.reason')}: ${t(`outReason.${after.out_reason}`)}`] : []
    const auto = after.in_is_auto && (before.in !== after.in || !before.in_is_auto) ? [`${t('dayForm.in')}: ${t('history.auto')}`] : []
    const manual = before.in_is_auto && !after.in_is_auto ? [`${t('dayForm.in')}: ${t('history.manual')}`] : []
    return [...numbers, ...reason, ...auto, ...manual]
  }
}
