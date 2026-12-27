import type { Locale, Stock } from '@plastic/contracts'
import { useI18n } from 'vue-i18n'
import { formatShortDay } from '../../shared/dates.ts'
import { useQuantity } from '../../shared/numbers.ts'
import { sectionOf, sectionTitle } from '../../shared/sections.ts'
import { useAmount, useCover } from './cover.ts'

type Item = Stock['items'][number]

/** Тексты строки склада: одни и те же в таблице и в карточках. */
export function useStockRow() {
  const { t, locale } = useI18n()
  const format = useQuantity()
  const amount = useAmount()
  const cover = useCover()
  const day = (date: string | null) => (date ? formatShortDay(date, locale.value as Locale) : '–')
  return (item: Item) => {
    const isPack = item.unit === 'pack'
    const noUsage = item.per_day === '0'
    return {
      section: t(sectionTitle(sectionOf(item))) + (item.size_code ? ` · ${t('report.sizeCode')} ${item.size_code}` : ''),
      balance: amount(item.closing, item.unit),
      /** Вес упаковки и остаток в килограммах. */
      pack: isPack && item.kg_per_pack ? t('stock.packWeight', { kg: format(item.kg_per_pack) }) : null,
      kg: isPack ? `${format(item.kg)} kg` : null,
      /** Пусто у готовой продукции, размеров и отходов: расход в производство считается только для сырья. */
      perDay: item.per_day === null ? null : noUsage ? t('stock.noUse') : amount(item.per_day, item.unit),
      cover: item.per_day === null || (noUsage && !item.closing.startsWith('-')) ? '–' : cover({ closing: item.closing, unit: item.unit, days: item.cover_days ?? 0 }),
      history: item.history_from && !noUsage ? t('stock.shortHistory', { date: day(item.history_from) }) : null,
      lastMove: day(item.last_move), lastCount: day(item.last_count),
    }
  }
}
