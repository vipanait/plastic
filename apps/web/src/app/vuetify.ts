import 'vuetify/styles'
import type { Locale } from '@plastic/contracts'
import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { en, id } from 'vuetify/locale'

export const createUi = (locale: Locale) =>
  createVuetify({
    locale: { locale, fallback: 'en', messages: { en, id } },
    icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
    // Уже 960 px — телефонный вид: верхняя панель и выдвижное меню.
    display: { mobileBreakpoint: 960 },
    theme: {
      defaultTheme: 'light',
      themes: {
        light: {
          colors: {
            background: '#FFFFFF',
            surface: '#FFFFFF',
            primary: '#00695C',
            soft: '#DDF0EC',
            'on-soft': '#004D43',
            error: '#8C1D18',
            success: '#1B5E20',
            warning: '#7A5200',
          },
        },
      },
    },
    // На фабрике сайтом пользуются с телефона: кнопки не ниже 44 px.
    defaults: { VBtn: { minHeight: 44 } },
  })
