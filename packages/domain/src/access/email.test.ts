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
