import { AccessError } from './errors.ts'

const MAX_LENGTH = 254
// Только ASCII: иначе похожие буквы Юникода после приведения регистра совпали бы с чужим адресом.
const PATTERN = /^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+\.[\x21-\x3f\x41-\x7e]+$/

/** Адрес человека. `value` показываем, по `normalized` ищем и сравниваем. */
export class Email {
  readonly value: string
  readonly normalized: string

  private constructor(value: string, normalized: string) {
    this.value = value
    this.normalized = normalized
  }

  static parse(raw: string): Email {
    const value = raw.trim()
    if (value.length > MAX_LENGTH || !PATTERN.test(value)) throw new AccessError('INVALID_EMAIL')
    const normalized = normalize(value)
    if (normalized.startsWith('@')) throw new AccessError('INVALID_EMAIL')
    return new Email(value, normalized)
  }
}

/** То же правило повторено в SQL (app.normalize_email). Общие примеры: test-data/normalize-email.json. */
function normalize(value: string): string {
  const [local = '', domain = ''] = value.toLowerCase().split('@')
  if (domain !== 'gmail.com') return `${local}@${domain}`
  return `${local.replace(/\+.*$/, '').replaceAll('.', '')}@${domain}`
}
