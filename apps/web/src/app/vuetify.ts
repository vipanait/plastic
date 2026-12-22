import 'vuetify/styles'
import type { Locale } from '@plastic/contracts'
import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { en, id } from 'vuetify/locale'

const field = { variant: 'outlined', density: 'comfortable', color: 'primary', rounded: 'lg' } as const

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
            'on-surface': '#1D1F2B',
            'on-background': '#1D1F2B',
            primary: '#00695C',
            dark: '#004D43',
            soft: '#DDF0EC',
            'on-soft': '#004D43',
            menu: '#F2F6F5',
            error: '#8C1D18',
          },
        },
      },
    },
    defaults: {
      VBtn: { height: 44, rounded: 'pill', variant: 'flat', class: 'text-none' },
      VTextField: field,
      VSelect: field,
    },
  })
