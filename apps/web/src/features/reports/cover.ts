import type { ProductUnit } from '@plastic/contracts'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'

/** Количество вместе с единицей: «20 kg» или «4 kemasan». */
export function useAmount() {
  const { t } = useI18n()
  const format = useQuantity()
  return (qty: string, unit: ProductUnit): string => (unit === 'pack' ? t('report.packs', { n: format(qty) }) : `${format(qty)} kg`)
}

/** На сколько хватит остатка, словами. Минус — это нехватка, а не отрицательное число дней. */
export function useCover() {
  const { n, t } = useI18n()
  const amount = useAmount()
  return ({ closing, unit, days }: { closing: string; unit: ProductUnit; days: number }): string => {
    if (Number(closing) < 0) return t('stock.shortage', { qty: amount(closing.replace('-', ''), unit) })
    if (Number(closing) === 0) return t('stock.out')
    return days === 0 ? t('stock.lessThanDay') : t('stock.days', { n: n(days) }, days)
  }
}
