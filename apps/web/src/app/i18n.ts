import type { Locale } from '@plastic/contracts'
import { createI18n } from 'vue-i18n'
import en from '../locales/en.json'
import id from '../locales/id.json'

export const createTexts = (locale: Locale) =>
  createI18n({ legacy: false, locale, fallbackLocale: 'en', messages: { en, id } })
