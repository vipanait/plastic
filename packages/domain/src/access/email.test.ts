import { expect, it } from 'vitest'
import cases from '../../test-data/normalize-email.json' with { type: 'json' }
import { Email } from './email.ts'

it.each(cases)('нормализует «$raw»', ({ raw, normalized }) => {
  expect(Email.parse(raw).normalized).toBe(normalized)
})

it.each(['', '   ', 'budi', 'budi@', '@example.com', 'a b@example.com', 'a@b@example.com', 'budi@example', '+x@gmail.com', '...@gmail.com', '\u212Aevin@example.com', 'бюджет@example.com'])(
  'отклоняет «%s»',
  (raw) => {
    expect(() => Email.parse(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_EMAIL' }))
  },
)

// Такое попадает в поле, когда адрес копируют из письма или списка. Исправить email потом нельзя.
it.each([
  'budi@gmail.com,', 'budi@gmail.com;', 'budi@gmail.com.', '<budi@gmail.com>', '"budi@gmail.com"', 'mailto:budi@gmail.com',
  'budi@example..com', 'budi@-example.com', 'budi@example.c', 'budi@example.com/',
])('отклоняет лишние символы: «%s»', (raw) => {
  expect(() => Email.parse(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_EMAIL' }))
})

it.each(["o'brien@example.com", 'budi_s-1+x@mail.example.co.id', 'budi@xn--80ak6aa92e.com'])('принимает «%s»', (raw) => {
  expect(Email.parse(raw).value).toBe(raw)
})

it('сохранённый адрес восстанавливается без проверки: иначе новое правило сломало бы весь список', () => {
  expect(Email.restore('budi@gmail.com,', 'budi@gmail.com,')).toMatchObject({ value: 'budi@gmail.com,', normalized: 'budi@gmail.com,' })
})

it('отклоняет адрес длиннее 254 символов', () => {
  const domain = '@example.com'
  expect(Email.parse('a'.repeat(254 - domain.length) + domain).value).toHaveLength(254)
  expect(() => Email.parse('a'.repeat(255 - domain.length) + domain)).toThrowError(
    expect.objectContaining({ code: 'INVALID_EMAIL' }),
  )
})

it('хранит адрес без пробелов по краям, но с точками', () => {
  expect(Email.parse(' Budi.S@gmail.com ').value).toBe('Budi.S@gmail.com')
})
