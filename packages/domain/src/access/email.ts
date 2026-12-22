import { AccessError } from './errors.ts'

const MAX_LENGTH = 254
// Только ASCII: иначе похожие буквы Юникода после приведения регистра совпали бы с чужим адресом.
// Кавычки, скобки, запятые и двоеточия попадают при копировании из письма, в настоящих адресах их нет.
const PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])$/i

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

  /** Адрес из базы. Не проверяем: после ужесточения правил старая запись сломала бы весь список. */
  static restore(value: string, normalized: string): Email {
    return new Email(value, normalized)
  }
}

/** То же правило повторено в SQL (app.normalize_email). Общие примеры: test-data/normalize-email.json. */
function normalize(value: string): string {
  const [local = '', domain = ''] = value.toLowerCase().split('@')
  if (domain !== 'gmail.com') return `${local}@${domain}`
  return `${local.replace(/\+.*$/, '').replaceAll('.', '')}@${domain}`
}
