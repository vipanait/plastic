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
            // Серая страница, на ней белые карточки.
            background: '#F6F8F7',
            surface: '#FFFFFF',
            'on-background': '#191C1B',
            'on-surface': '#191C1B',
            primary: '#00695C',
            soft: '#DDF0EC',
            'on-soft': '#004D43',
            error: '#8C1D18',
            success: '#1B5E20',
            warning: '#7A5200',
          },
          // Итог на белом: основной текст #191C1B, второстепенный #424544, линии #C0C9C5.
          variables: { 'high-emphasis-opacity': 1, 'medium-emphasis-opacity': 0.82, 'border-color': '#163728', 'border-opacity': 0.27 },
        },
      },
    },
    // На фабрике сайтом пользуются с телефона: кнопки не ниже 44 px.
    defaults: {
      VBtn: { minHeight: 44 },
      // Поля белые и на серой странице.
      VTextField: { bgColor: 'surface' },
      VSelect: { bgColor: 'surface' },
      // Разделы на странице: белая поверхность с тонкой границей, как у карточек.
      VExpansionPanels: { variant: 'accordion', elevation: 0, rounded: 'lg', class: 'border' },
    },
  })
