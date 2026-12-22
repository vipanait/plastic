import { errorCodes } from '@plastic/contracts'
import { expect, it } from 'vitest'
import en from '../locales/en.json'
import id from '../locales/id.json'
import { createTexts, pickLocale } from './i18n.ts'

const flatten = (value: object, prefix = ''): [string, string][] =>
  Object.entries(value).flatMap(([key, item]) =>
    typeof item === 'string' ? [[prefix + key, item] as [string, string]] : flatten(item as object, `${prefix}${key}.`),
  )

it('наборы ключей id и en одинаковы, пустых и русских значений нет', () => {
  const [indonesian, english] = [flatten(id), flatten(en)]
  expect(indonesian.map(([key]) => key)).toEqual(english.map(([key]) => key))
  for (const [key, value] of [...indonesian, ...english]) expect(value, key).toMatch(/^[^а-яё]+$/i)
})

it('у каждого кода ошибки API есть перевод', () => {
  // Эти три кода сайт показывает не текстом ошибки, а отдельным экраном.
  const screens = ['UNAUTHENTICATED', 'ACCESS_NOT_ALLOWED', 'NOT_FOUND']
  for (const code of [...errorCodes, 'NETWORK'].filter((code) => !screens.includes(code))) {
    expect(Object.keys(en.error), code).toContain(code)
  }
})

it('знак @ и имя в тексте показываются как есть', () => {
  const { t } = createTexts('en').global
  expect(t('error.INVALID_EMAIL')).toBe('Enter an email, for example name@gmail.com')
  expect(t('home.title', { name: 'Budi {x} @y' })).toBe('Budi {x} @y, the system is in development')
})

it.each([
  ['en', ['id'], 'en'],
  [null, ['en-US'], 'en'],
  [null, ['ru', 'en'], 'en'],
  [null, ['ru'], 'id'],
  [null, [], 'id'],
] as const)('язык: профиль %s, браузер %s → %s', (saved, browser, expected) => {
  expect(pickLocale(saved, browser)).toBe(expected)
})
