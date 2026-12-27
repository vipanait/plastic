import { useI18n } from 'vue-i18n'

/** Количество из API в виде, привычном для языка: 1500.5 → «1.500,5» или «1,500.5». */
export function useQuantity() {
  const { n } = useI18n()
  return (value: string): string => n(Number(value), { maximumFractionDigits: 2 })
}

/** В чём считается позиция: «Kilogram» или «Kemasan 2,5 kg». */
export function useUnit() {
  const { t } = useI18n()
  const format = useQuantity()
  return ({ kg_per_pack }: { kg_per_pack: string | null }): string => (kg_per_pack === null ? t('unit.kg') : t('unit.packWeight', { kg: format(kg_per_pack) }))
}

/** Чем считать, вводя число в форму: «Kilogram» или «Kemasan · 5 kg/kemasan». */
export function useCountedIn() {
  const { t } = useI18n()
  const format = useQuantity()
  return ({ unit, kg_per_pack }: { unit: 'kg' | 'pack'; kg_per_pack: string | null }): string =>
    (unit === 'pack' && kg_per_pack !== null ? t('unit.packEach', { kg: format(kg_per_pack) }) : t(`unit.${unit}`))
}

/** Разница со знаком: «+5» или «-5». */
export function useDifference() {
  const { n } = useI18n()
  return (value: string): string => n(Number(value), { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
}
