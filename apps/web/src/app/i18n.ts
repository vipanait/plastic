import type { Locale } from '@plastic/contracts'
import { createI18n } from 'vue-i18n'
import en from '../locales/en.json'
import id from '../locales/id.json'

export const createTexts = (locale: Locale) =>
  createI18n({ legacy: false, locale, fallbackLocale: 'en', messages: { en, id } })

const isLocale = (value: string): value is Locale => value === 'id' || value === 'en'

/** Язык из профиля, иначе первый подходящий язык браузера, иначе индонезийский. */
export function pickLocale(saved: string | null, browser: readonly string[]): Locale {
  return [saved ?? '', ...browser].map((tag) => tag.toLowerCase().split('-')[0]!).find(isLocale) ?? 'id'
}
