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
            // Светлая голубоватая страница, на ней белые карточки.
            background: '#F4F8FA',
            surface: '#FFFFFF',
            'on-background': '#172026',
            'on-surface': '#172026',
            primary: '#005F7A',
            'on-primary': '#FFFFFF',
            soft: '#D8F1FA',
            'on-soft': '#003E52',
            error: '#8C1D18',
            success: '#1B5E20',
            warning: '#7A5200',
          },
          // Основной текст без прозрачности, второстепенный чуть бледнее, линии тонкие и не спорят с текстом.
          variables: { 'high-emphasis-opacity': 1, 'medium-emphasis-opacity': 0.82, 'border-color': '#223E4C', 'border-opacity': 0.27 },
        },
      },
    },
    // На фабрике сайтом пользуются с телефона: кнопки не ниже 44 px.
    defaults: {
      VBtn: { minHeight: 44 },
      // Поля белые и на голубоватой странице.
      VTextField: { bgColor: 'surface' },
      VSelect: { bgColor: 'surface' },
      // Разделы на странице: белая поверхность с тонкой границей, как у карточек.
      VExpansionPanels: { variant: 'accordion', elevation: 0, rounded: 'lg', class: 'border' },
    },
  })
