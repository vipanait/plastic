import { useI18n } from 'vue-i18n'

/** Количество из API в виде, привычном для языка: 1500.5 → «1.500,5» или «1,500.5». */
export function useQuantity() {
  const { n } = useI18n()
  return (value: string): string => n(Number(value), { maximumFractionDigits: 2 })
}

/** Разница со знаком: «+5» или «-5». */
export function useDifference() {
  const { n } = useI18n()
  return (value: string): string => n(Number(value), { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
}
