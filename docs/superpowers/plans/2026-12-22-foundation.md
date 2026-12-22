# Каркас системы фабрики: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** сайт на Vercel, куда через Google входят только люди из списка, а администратор управляет этим списком.

**Architecture:** monorepo из статического сайта и отдельного API. API разделён на слои DDD: домен, прикладной,
инфраструктура, представление. Браузер ходит в Supabase только за входом, а в базу — только через API.

**Tech Stack:** TypeScript, Vue 3, Vuetify, Hono, Zod, Drizzle, Supabase (Postgres, Auth), Vitest, GitHub Actions, Vercel.

**Spec:** [2026-12-22-foundation-design.md](../specs/2026-12-22-foundation-design.md). Экраны: `docs/design/*.png`.
Тексты: `docs/design/texts.json`.

## Global Constraints

- Версии: Node 24 (`devEngines.runtime`: `24.x`, `onFail: download`), pnpm 12.18.0, TypeScript **6.0.3**, hono 5.0.4,
  @hono/zod-openapi 1.6.5, zod 4.6.7, drizzle-orm 0.45.4, postgres 4.3.0, jose 6.3.1, vue 3.5.48, vuetify 4.4.1,
  vue-router 5.7.6, vue-i18n 11.5.2, vite 8.4.5, @vitejs/plugin-vue 6.1.2, vite-plugin-vuetify 2.1.3, vue-tsc 3.4.4,
  @supabase/supabase-js 2.120.1, vitest 5.1.2, dependency-cruiser 18.9.1.
- TypeScript 7 не брать: `vue-tsc` 3.4.4 с ним падает. Node 25 не брать: dependency-cruiser на нём не запускается.
- Локальные пакеты отдают исходники (`"exports": {".": "./src/index.ts"}`), импорты с расширением `.ts`. `vercel build` для API
  не используем: собранная им функция ссылается на исходники и падает. API собирает `apps/api/scripts/build.ts` в один файл.
- Репозиторий публичный: никаких паролей, ключей, настоящих email и файлов Excel. В тестах только `example.com` и
  вымышленные адреса `gmail.com`.
- Роли: `worker`, `manager`, `admin`. Статусы: `active`, `blocked`. Языки: `id`, `en`.
- JSON в API — `snake_case`. Ошибка: `{ "error": { "code": string, "fields"?: string[] } }`.
- Токены и email не попадают в логи. `v-html` не используется.
- Палитра: основной `#00695C`, тёмный `#004D43`, светлый `#DDF0EC`, фон меню `#F2F6F5`. Кнопки и поля не ниже 44 px.
- Схема базы `app`, роль API `plastic_api`, функция хука `app.before_user_created`.
- В тестах с `…` проверку задают название и комментарий рядом, тело пишет исполнитель.
- Каждое сообщение коммита заканчивается строкой `Co-Authored-By`, которую требует среда исполнителя.

## Review Focus

1. Два администратора одновременно понижают друг друга: один обязательно остаётся (задача 4).
2. Токен истёк, пока страница открыта: сайт обновляет его и повторяет запрос один раз, а не показывает ошибку (задача 7).
3. Человека заблокировали во время работы: следующий запрос приводит на экран отказа без бесконечной переадресации (задача 7).
4. Двойное нажатие «Добавить» на медленном интернете: создаётся одна запись, кнопка на время запроса выключена (задача 9).
5. Email вставлен с пробелами или заглавными буквами, либо с точками в Gmail: это тот же человек, а не новый (задачи 2, 3).

## Структура файлов

```text
packages/domain/src/access/      email, role, member, policies, member-repository, errors
packages/domain/test-data/       normalize-email.json: общие примеры для TypeScript и SQL
packages/contracts/src/          access.ts, error.ts: схемы Zod
apps/api/src/application/access/ сценарии и ports.ts
apps/api/src/infrastructure/     db/ (схема, репозитории, транзакция), auth/ (токен, Supabase)
apps/api/src/presentation/       route.ts (роли маршрутов), access-routes.ts, errors.ts, app.ts
apps/api/src/composition.ts      единственная точка сборки; src/index.ts: вход для Vercel
apps/api/scripts/                add-first-admin.ts, write-openapi.ts
apps/web/src/                    app/, locales/, shared/, features/auth/, features/home/, features/users/
supabase/                        config.jsonc, migrations/, seed.sql (только локальная база)
.github/workflows/ci.yml         тесты и выпуск
```

---

### Task 1: Репозиторий, сборка и проверка слоёв

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.dependency-cruiser.cjs`,
  `vitest.config.ts`, `README.md`, по `package.json` и `tsconfig.json` в `apps/api`, `apps/web`, `packages/domain`, `packages/contracts`
- Test: `tooling/layers.test.ts`

**Interfaces:**
- Produces: команды корня `pnpm typecheck`, `pnpm test:unit`, `pnpm test:db`, `pnpm lint:layers`, `pnpm build`; пакеты
  `@plastic/domain`, `@plastic/contracts`, `@plastic/api`, `@plastic/web`.

- [ ] **Step 1:** `git init -b main`. `.gitignore`: `node_modules`, `dist`, `.vercel`, `.env*` кроме `.env.example`,
  `supabase/.temp`, `supabase/.branches`, `*.xlsx`, `*.xls`, `*.csv`, `.DS_Store`.
- [ ] **Step 2:** Создать пакеты с версиями из Global Constraints и пустыми `src/index.ts`. `test:unit` исключает
  `*.db.test.ts`, `test:db` запускает только их.
- [ ] **Step 3: Написать падающий тест** `tooling/layers.test.ts`. Он создаёт во временной папке файлы-нарушители с той же
  структурой каталогов и запускает на них `.dependency-cruiser.cjs`:

```ts
it.each([
  ['packages/domain/src/a.ts', 'zod', 'domain-is-pure'],
  ['apps/api/src/application/a.ts', '../infrastructure/b.ts', 'application-only-domain'],
  ['apps/api/src/infrastructure/a.ts', '../presentation/b.ts', 'infrastructure-no-presentation'],
  ['apps/api/src/presentation/a.ts', '../infrastructure/b.ts', 'presentation-no-infrastructure'],
  ['packages/contracts/src/a.ts', '@plastic/domain', 'contracts-only-zod'],
  ['apps/web/src/a.ts', '@plastic/api', 'web-no-api'],
])('%s не может импортировать %s', (from, to, rule) => {
  expect(violations(from, to)).toContain(rule)
})
```

- [ ] **Step 4:** `pnpm test:unit` → FAIL: правил нет.
- [ ] **Step 5:** Описать шесть правил по таблице FND-5. Прикладной слой видит только домен, представление — прикладной и
  контракты. `composition.ts` и `scripts/` исключены из правил.
- [ ] **Step 6:** `pnpm test:unit && pnpm lint:layers && pnpm typecheck` → всё проходит.
- [ ] **Step 7:** Коммит `chore: set up workspace and layer rules`.

---

### Task 2: Домен доступа

**Files:**
- Create: `packages/domain/src/access/{email,role,member,policies,member-repository,errors}.ts`,
  `packages/domain/test-data/normalize-email.json`
- Test: `packages/domain/src/access/{email,member,policies}.test.ts`

**Interfaces:**
- Produces:

```ts
type Role = 'worker' | 'manager' | 'admin'
type MemberStatus = 'active' | 'blocked'
type AccessErrorCode = 'INVALID_EMAIL' | 'INVALID_NAME' | 'CANNOT_CHANGE_SELF' | 'LAST_ADMIN' | 'ALREADY_LINKED'
class AccessError extends Error { readonly code: AccessErrorCode }
class Email { static parse(raw: string): Email; readonly value: string; readonly normalized: string }
interface MemberState { id: string; email: Email; fullName: string; role: Role; status: MemberStatus
  authUserId: string | null; locale: 'id' | 'en' | null; version: number; createdBy: string | null }
class Member {
  static create(p: { id: string; email: Email; fullName: string; role: Role; createdBy: string | null }): Member
  static restore(state: MemberState): Member
  get state(): Readonly<MemberState>
  changeRole(role: Role): void; rename(fullName: string): void; block(): void; unblock(): void
  linkAccount(authUserId: string): void
}
function ensureNotSelf(actorId: string, targetId: string): void
function ensureAdminRemains(activeAdminIds: readonly string[], leavingId: string): void
interface MemberRepository {
  findById(id: string, opts?: { lock: boolean }): Promise<Member | null>
  findByAuthUserId(authUserId: string): Promise<Member | null>
  findByNormalizedEmail(normalized: string, opts?: { lock: boolean }): Promise<Member | null>
  lockActiveAdmins(): Promise<Member[]>            // SELECT … FOR UPDATE ORDER BY id
  list(): Promise<Member[]>                        // по full_name, затем id
  add(member: Member): Promise<'added' | 'email_taken'>
  save(member: Member, expectedVersion: number): Promise<'saved' | 'version_conflict'>  // version + 1
  saveLink(member: Member): Promise<void>          // version не меняет
  setLocale(id: string, locale: 'id' | 'en'): Promise<void>  // version не меняет
}
```

- [ ] **Step 1:** Записать общие примеры в `normalize-email.json`:

```json
[
  { "raw": "Budi@Example.com", "normalized": "budi@example.com" },
  { "raw": "  budi@example.com ", "normalized": "budi@example.com" },
  { "raw": "Budi.San.toso+pabrik@gmail.com", "normalized": "budisantoso@gmail.com" },
  { "raw": "budi.santoso+pabrik@example.com", "normalized": "budi.santoso+pabrik@example.com" },
  { "raw": "a.b@GMAIL.COM", "normalized": "ab@gmail.com" }
]
```

- [ ] **Step 2: Написать падающие тесты:**

```ts
it.each(cases)('нормализует $raw', ({ raw, normalized }) => expect(Email.parse(raw).normalized).toBe(normalized))
it.each(['', '   ', 'budi', 'budi@', '@example.com', 'a b@example.com', '+x@gmail.com'])('отклоняет «%s»', (raw) =>
  expect(() => Email.parse(raw)).toThrowError(expect.objectContaining({ code: 'INVALID_EMAIL' })))
it('value хранит адрес без пробелов по краям, но с точками', () =>
  expect(Email.parse(' Budi.S@gmail.com ').value).toBe('Budi.S@gmail.com'))

it('имя обрезается по краям, пустое и длиннее 120 символов отклоняется', () => {
  const m = member(); m.rename('  Budi  '); expect(m.state.fullName).toBe('Budi')
  for (const bad of ['', '   ', 'a'.repeat(121)]) expect(() => m.rename(bad)).toThrowError(expect.objectContaining({ code: 'INVALID_NAME' }))
})
it('новый человек активен, не привязан, версия 1', () =>
  expect(member().state).toMatchObject({ status: 'active', authUserId: null, locale: null, version: 1 }))
it('повторная привязка того же аккаунта допустима, другого — нет', () => {
  const m = member(); m.linkAccount('u1'); m.linkAccount('u1')
  expect(() => m.linkAccount('u2')).toThrowError(expect.objectContaining({ code: 'ALREADY_LINKED' }))
})
it('себя менять нельзя', () =>
  expect(() => ensureNotSelf('a', 'a')).toThrowError(expect.objectContaining({ code: 'CANNOT_CHANGE_SELF' })))
it('последнего администратора убрать нельзя, одного из двух можно', () => {
  expect(() => ensureAdminRemains(['a'], 'a')).toThrowError(expect.objectContaining({ code: 'LAST_ADMIN' }))
  expect(() => ensureAdminRemains(['a', 'b'], 'a')).not.toThrow()
  expect(() => ensureAdminRemains(['a'], 'worker')).not.toThrow()
})
```

- [ ] **Step 3:** `pnpm test:unit packages/domain` → FAIL: модулей нет.
- [ ] **Step 4:** Реализовать интерфейсы выше. Точки и часть после `+` убираются только для `gmail.com`.
- [ ] **Step 5:** `pnpm test:unit packages/domain && pnpm lint:layers` → PASS.
- [ ] **Step 6:** Коммит `feat: add access domain`.

---

### Task 3: База: таблицы, права и хук

Нужен запущенный Docker Desktop. Supabase CLI 3.7.0 ставится зависимостью корня и вызывается через `pnpm exec supabase`,
глобальную версию не трогаем. pnpm должен разрешить этому пакету установочный скрипт.

**Files:**
- Create: `supabase/config.toml` (`pnpm exec supabase init`), `supabase/migrations/<время>_access.sql`, `supabase/seed.sql`
- Test: `apps/api/test/db/{schema,hook,permissions}.db.test.ts`, `apps/api/test/db/helpers.ts`

**Interfaces:**
- Produces: таблицы `app.members` и `app.audit_log` с колонками из FND-8; `app.normalize_email(text) returns text`;
  `app.before_user_created(event jsonb) returns jsonb`; роль `plastic_api`. Для тестов:
  `asRole<T>(role: string, fn: (sql: Sql) => Promise<T>): Promise<T>` и `resetDb(): Promise<void>`.

- [ ] **Step 1:** `pnpm exec supabase init`. В `config.toml`: `[api] enabled = false`, `[auth.email] enable_signup = false`,
  `enable_anonymous_sign_ins = false`, `enable_manual_linking = false`, а также

```toml
[auth.hook.before_user_created]
enabled = true
uri = "pg-functions://postgres/app/before_user_created"
```

- [ ] **Step 2: Написать падающие тесты:**

```ts
it.each(cases)('SQL нормализует $raw так же, как домен', async ({ raw, normalized }) =>
  expect(await normalizeInSql(raw)).toBe(normalized))

// под ролью supabase_auth_admin
it.each([
  ['из списка', 'budi@example.com', {}],
  ['из списка, другой регистр', 'BUDI@example.com', {}],
  ['не из списка', 'stranger@gmail.com', DENIED],
  ['заблокирован', 'joko@example.com', DENIED],
  ['пустой', '', DENIED],
  ['без email', null, DENIED],
])('хук: %s', async (_name, email, expected) => expect(await callHook(email)).toEqual(expected))
// DENIED = { error: { http_code: 403, message: 'ACCESS_NOT_ALLOWED' } }

it('plastic_api не меняет и не удаляет журнал', async () => {
  for (const q of ["update app.audit_log set action = 'x'", 'delete from app.audit_log', 'delete from app.members'])
    await expect(asRole('plastic_api', (s) => s.unsafe(q))).rejects.toMatchObject({ code: '42501' })
})
it.each(['anon', 'authenticated'])('%s не читает ничего', async (role) => {
  for (const t of ['members', 'audit_log'])
    await expect(asRole(role, (s) => s.unsafe(`select * from app.${t}`))).rejects.toMatchObject({ code: '42501' })
})
it('supabase_auth_admin не меняет людей и не читает журнал', async () => {
  for (const q of ["update app.members set role = 'admin'", 'select * from app.audit_log'])
    await expect(asRole('supabase_auth_admin', (s) => s.unsafe(q))).rejects.toMatchObject({ code: '42501' })
})
it('RLS включена на всех таблицах схемы app', async () => expect(await tablesWithoutRls('app')).toEqual([]))
```

- [ ] **Step 3:** `pnpm exec supabase db start && pnpm test:db` → FAIL: схемы `app` нет.
- [ ] **Step 4:** Написать миграцию одним файлом:
  - `members`: `check` на `role`, `status`, `locale`; `unique` на `email_normalized` и `auth_user_id`; `version integer not null default 1`;
  - `audit_log`: `id bigint generated always as identity`, `before` и `after` типа `jsonb`, `check`: `actor_id` пуст
    тогда и только тогда, когда `actor_kind = 'system'`;
  - `create role plastic_api login noinherit` **без пароля**. Пароль задаётся вне репозитория;
  - права и политики точно по таблице FND-8. У функций `revoke execute … from public, anon, authenticated`, затем `grant`
    для `supabase_auth_admin`. Обе функции `security invoker`, `set search_path = ''`, `normalize_email` — `immutable`.
- [ ] **Step 5:** В `seed.sql` задать `plastic_api` пароль `local-only`. Этот файл применяется только к локальной базе.
- [ ] **Step 6:** `pnpm exec supabase db reset && pnpm test:db` → PASS.
- [ ] **Step 7:** Коммит `feat: add access schema, permissions and signup hook`.

---

### Task 4: Сценарии и репозитории

**Files:**
- Create: `apps/api/src/application/access/{ports,errors,add-member,update-member,link-account,get-current-member,change-locale,list-members}.ts`,
  `apps/api/src/infrastructure/db/{client,schema,member-repository,audit-log,unit-of-work}.ts`
- Test: `apps/api/test/application/*.db.test.ts`

**Interfaces:**
- Consumes: типы задачи 2, таблицы и `resetDb` задачи 3.
- Produces:

```ts
type Actor = { kind: 'member'; id: string } | { kind: 'system' }
type AuditAction = 'member.added' | 'member.updated' | 'member.linked'
interface AuditLog { record(e: { actor: Actor; action: AuditAction; entityId: string; before: object | null; after: object }): Promise<void> }
interface UnitOfWork { run<T>(work: (tx: { members: MemberRepository; audit: AuditLog }) => Promise<T>): Promise<T> }
interface IdentityProvider { getGoogleIdentity(accessToken: string): Promise<{ authUserId: string; email: string } | null> }
type ApplicationErrorCode = 'EMAIL_ALREADY_EXISTS' | 'MEMBER_NOT_FOUND' | 'VERSION_CONFLICT' | 'ACCESS_NOT_ALLOWED' | 'FORBIDDEN'
class ApplicationError extends Error { readonly code: ApplicationErrorCode }
interface MemberDto { id: string; email: string; fullName: string; role: Role; status: MemberStatus
  hasSignedIn: boolean; locale: 'id' | 'en' | null; version: number }

addMember(uow)(actor: Actor, input: { email: string; fullName: string; role: Role }): Promise<MemberDto>
updateMember(uow)(actorId: string, input: { id: string; version: number; role?: Role; status?: MemberStatus; fullName?: string }): Promise<MemberDto>
linkAccount(uow, identity)(input: { authUserId: string; accessToken: string }): Promise<MemberDto>
getCurrentMember(uow, link)(input: { authUserId: string; accessToken: string }): Promise<MemberDto>
changeLocale(uow)(memberId: string, locale: 'id' | 'en'): Promise<MemberDto>
listMembers(uow)(): Promise<MemberDto[]>
createDb(url: string): Db   // postgres(url, { prepare: false, max: 1 })
```

- [ ] **Step 1: Написать падающие тесты** на настоящей локальной базе под ролью `plastic_api`, `IdentityProvider` подменён.
  Тесты на одновременность открывают два отдельных `createDb`: на одном соединении запросы встанут в очередь и гонки не будет.

```ts
it('добавление пишет человека и журнал', …)            // audit: member.added, before = null, after.role = 'worker'
it('тот же Gmail с точками — EMAIL_ALREADY_EXISTS', …) // budi.s@gmail.com, затем BudiS@gmail.com; в журнале одна запись
it('два одновременных добавления одного email дают одну запись', …)  // Promise.allSettled: 1 fulfilled, 1 EMAIL_ALREADY_EXISTS
it('устаревшая версия — VERSION_CONFLICT, журнал пуст', …)
it('роль и блокировка себя — CANNOT_CHANGE_SELF, своё имя менять можно', …)
it('ошибка записи журнала откатывает изменение', …)    // audit.record бросает → роль в базе прежняя
it('два администратора одновременно понижают друг друга: остаётся один', async () => {
  const r = await Promise.allSettled([demote(a, b), demote(b, a)])
  expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect(await countActiveAdmins()).toBe(1)
})
it('первый вход привязывает аккаунт', …)               // hasSignedIn = true, audit: member.linked, version прежняя
it('параллельный первый вход: оба ответа одинаковы, запись member.linked одна', …)
it.each(['identity = null', 'email не из списка', 'заблокирован', 'запись привязана к другому аккаунту'])(
  'первый вход, %s — ACCESS_NOT_ALLOWED', …)
it('заблокированный с привязанным аккаунтом — ACCESS_NOT_ALLOWED', …)
it('смена языка не меняет version и не пишет журнал', …)
```

- [ ] **Step 2:** `pnpm test:db apps/api/test/application` → FAIL.
- [ ] **Step 3:** Реализовать сценарии. Порядок в `updateMember`: `lockActiveAdmins()`, если меняется роль или статус →
  проверить, что автор ещё среди активных администраторов, иначе `FORBIDDEN` → `findById` с блокировкой →
  сверить версию → `ensureNotSelf` → `ensureAdminRemains`, если администратор уходит → методы `Member` → `save` →
  `audit.record`. В `before` и `after` пишутся `role`, `status`, `full_name`, а при добавлении также `email`.
- [ ] **Step 4:** Реализовать репозитории на Drizzle. Нарушение `unique` по email превращать в `email_taken` через
  `on conflict do nothing`, а не разбором текста ошибки.
- [ ] **Step 5:** `pnpm test:db && pnpm lint:layers && pnpm typecheck` → PASS.
- [ ] **Step 6:** Коммит `feat: add access use cases`.

---

### Task 5: API

**Files:**
- Create: `packages/contracts/src/{access,error}.ts`, `apps/api/src/presentation/{route,access-routes,errors,app}.ts`,
  `apps/api/src/infrastructure/auth/{token-verifier,supabase-identity}.ts`, `apps/api/src/{composition,index,env}.ts`,
  `apps/api/scripts/write-openapi.ts`, `apps/api/openapi.json`, `apps/api/vercel.json`, `apps/api/.env.example`
- Test: `apps/api/test/http/*.db.test.ts`, `apps/api/src/presentation/route.test.ts`, `apps/api/src/infrastructure/auth/*.test.ts`

**Interfaces:**
- Consumes: сценарии задачи 4.
- Produces, `@plastic/contracts`:

```ts
memberSchema        // { id, email, full_name, role, status, has_signed_in, version }
meSchema            // { id, email, full_name, role, locale }
addMemberSchema     // strict { email, full_name, role }
updateMemberSchema  // strict { version, role?, status?, full_name? }, хотя бы одно поле кроме version
changeLocaleSchema  // strict { locale }
errorCodes          // as const: все коды из списка ниже
errorSchema         // { error: { code, fields? } }
// и типы: Member, Me, AddMember, UpdateMember, ApiErrorBody
```

- Produces, API: `createApp(deps: AppDeps): OpenAPIHono`, `route({ method, path, access: 'public' | Role[], … })`.
  `access` обязателен по типу. Список отдаёт `{ members: Member[] }`, остальные маршруты — сам объект, POST отвечает 201.
- Коды ответов: 400 `VALIDATION_FAILED`, `INVALID_EMAIL`, `INVALID_NAME`; 401 `UNAUTHENTICATED`; 403 `ACCESS_NOT_ALLOWED`,
  `FORBIDDEN`; 404 `NOT_FOUND`, `MEMBER_NOT_FOUND`; 409 `EMAIL_ALREADY_EXISTS`, `VERSION_CONFLICT`, `LAST_ADMIN`,
  `CANNOT_CHANGE_SELF`; 500 `INTERNAL_ERROR`.
- Переменные API: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`. `env.ts` проверяет их через Zod при старте.

- [ ] **Step 1: Написать падающие тесты.** Токены подписывает тестовая пара ES256, открытый ключ передаётся в проверку:

```ts
it('каждый маршрут приложения объявлен через route() с access', () => expect(undeclaredRoutes(app)).toEqual([]))
it('приложение не собирается с маршрутом мимо route()', …)   // app.get('/x', …) → undeclaredRoutes = ['GET /x']
describe.each(protectedRoutes)('%s %s', () => {
  it('без токена 401', …); it('заблокированный 403 ACCESS_NOT_ALLOWED', …)
  it('чужая роль 403 FORBIDDEN', …)                          // только для маршрутов admin: worker и manager
  it('нужная роль 2xx', …)
})
it.each(['истёк', 'чужая подпись', 'чужой issuer', 'чужая aud', 'alg none', 'HS256'])('токен: %s — 401', …)
it('PATCH members с полем email — 400, fields = ["email"]', …)
it('PATCH me с полем role — 400', …)
it('health отвечает ровно { status: "ok" }', …)
it('внутренняя ошибка: тело { error: { code: "INTERNAL_ERROR" } }, в логе нет email и токена', …)
it('openapi.json совпадает со сгенерированным', …)

// supabase-identity: fetch подменён
it('берёт email из identity с provider google и email_verified = true', …)
it.each(['нет identity google', 'email_verified = false', 'ответ 401', 'id не совпал с sub токена'])('%s — null', …)
```

- [ ] **Step 2:** `pnpm test:unit apps/api && pnpm test:db apps/api/test/http` → FAIL.
- [ ] **Step 3:** Проверка токена: `jose`, `createRemoteJWKSet` на `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`,
  `algorithms: ['ES256']`, `issuer: <SUPABASE_URL>/auth/v1`, `audience: 'authenticated'`, обязательные `sub` и `exp`.
- [ ] **Step 4:** `supabase-identity.ts`: GET `<SUPABASE_URL>/auth/v1/user` с токеном человека и `apikey`. Email брать из
  `identities[].identity_data`, не из `user_metadata`. Время ожидания 5 секунд.
- [ ] **Step 5:** Маршруты FND-9, единый обработчик ошибок, сборка в `composition.ts`. `vercel.json`:
  `{ "framework": null, "git": { "deploymentEnabled": false } }`, регион `sin1` задаёт `scripts/build.ts`.
- [ ] **Step 6:** `pnpm test:unit && pnpm test:db && pnpm lint:layers && pnpm typecheck` → PASS.
- [ ] **Step 7:** Коммит `feat: add access API`.

---

### Task 6: Команда первого администратора

**Files:**
- Create: `apps/api/scripts/add-first-admin.ts`
- Test: `apps/api/test/scripts/add-first-admin.db.test.ts`

**Interfaces:**
- Consumes: `addMember` с `{ kind: 'system' }`.
- Produces: `pnpm --filter @plastic/api add-first-admin --email <адрес> --name <имя>`. Строка подключения запрашивается
  скрытым вводом, а в тестах берётся из `DATABASE_URL`. Код выхода 0 или 1.

- [ ] **Step 1: Написать падающие тесты:** создаёт активного `admin` с `created_by = null` и журналом
  `actor_kind = 'system'`; повтор с тем же email завершается кодом 1 и текстом «Этот email уже есть в списке»; работает,
  когда другой администратор уже есть (аварийный случай FND-6); строка подключения не попадает в вывод даже при ошибке.
- [ ] **Step 2:** `pnpm test:db apps/api/test/scripts` → FAIL. Реализовать. Повторить → PASS.
- [ ] **Step 3:** Коммит `feat: add first admin command`.

---

### Task 7: Сайт: вход, отказ, язык и связь с API

**Files:**
- Create: `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/.env.example`, `apps/web/src/app/{main.ts,App.vue,router.ts,vuetify.ts,i18n.ts}`,
  `apps/web/src/locales/{id,en}.json`, `apps/web/src/shared/{api-client,supabase}.ts`,
  `apps/web/src/features/auth/{session.ts,LoginPage.vue,DeniedPage.vue,CallbackPage.vue,LanguageSwitch.vue}`
- Test: рядом с кодом, `*.test.ts`

**Interfaces:**
- Consumes: `@plastic/contracts`.
- Produces:

```ts
class ApiError extends Error { readonly code: string; readonly status: number; readonly fields: string[] }
createApi(d: { baseUrl: string; getToken(): Promise<string | null>; refresh(): Promise<string | null>; fetch?: typeof fetch }): {
  me(): Promise<Me>; setLocale(l: 'id' | 'en'): Promise<Me>
  listMembers(): Promise<Member[]>; addMember(b: AddMember): Promise<Member>; updateMember(id: string, b: UpdateMember): Promise<Member>
}
useSession(): { me: Ref<Me | null>; signIn(): Promise<void>; signOut(): Promise<void>; load(): Promise<void> }
pickLocale(saved: string | null, browser: readonly string[]): 'id' | 'en'
// маршруты: /login, /denied, /auth/callback, /, /users (meta.role = 'admin')
```

- [ ] **Step 1:** Перенести `docs/design/texts.json` в `id.json` и `en.json`. Русский в сайт не попадает.
- [ ] **Step 2: Написать падающие тесты:**

```ts
it('наборы ключей id и en одинаковы, пустых значений нет', …)
it('у каждого кода ошибки API есть перевод error.<код>', …)   // кроме UNAUTHENTICATED, ACCESS_NOT_ALLOWED, NOT_FOUND
it.each([['en', ['id'], 'en'], [null, ['en-US'], 'en'], [null, ['ru', 'en'], 'en'], [null, ['ru'], 'id'], [null, [], 'id']])(
  'язык: профиль %s, браузер %s → %s', (s, b, r) => expect(pickLocale(s, b)).toBe(r))
it('401 → одно обновление токена и один повтор', …)            // ровно 2 запроса, результат успешный
it('повторный 401 → выход и /login, без цикла', …)
it('403 ACCESS_NOT_ALLOWED → выход из Supabase и /denied', …)
it('обрыв сети → ApiError с кодом NETWORK', …)
it('/auth/callback с ACCESS_NOT_ALLOWED в адресе (query или hash) → /denied, адрес очищен', …)
it('/auth/callback с другой ошибкой → /login с текстом login.failed', …)
it('worker на /users → /', …)
it('«Войти другим аккаунтом» передаёт prompt=select_account', …)
```

- [ ] **Step 3:** `pnpm test:unit apps/web` → FAIL.
- [ ] **Step 4:** Реализовать. Supabase: `flowType: 'pkce'`, `redirectTo: <origin>/auth/callback`. Переключатель языка до
  входа меняет только экран, после входа сохраняет выбор через `setLocale`. Тема Vuetify — палитра из Global
  Constraints, шрифт `@fontsource/roboto` 5.3.1, иконки `@mdi/js` 7.4.47. Вид: `login.png`, `phone-login.png`, `phone-denied.png`.
- [ ] **Step 5:** `pnpm test:unit apps/web && pnpm typecheck && pnpm build` → PASS.
- [ ] **Step 6:** Коммит `feat: add sign-in and localization`.

---

### Task 8: Сайт: каркас страниц и главная

**Files:**
- Create: `apps/web/src/app/AppShell.vue`, `apps/web/src/features/home/{HomePage.vue,ConveyorImage.vue}`
- Test: `apps/web/src/app/AppShell.test.ts`, `apps/web/src/features/home/HomePage.test.ts`

**Interfaces:**
- Consumes: `useSession`, `LanguageSwitch`.
- Produces: `AppShell` со слотом страницы. Ширина до 960 px — верхняя панель и выдвижное меню, шире — меню слева.

- [ ] **Step 1: Написать падающие тесты:** у `admin` в меню ровно «Beranda» и «Pengguna»; у `worker` и `manager` навигации
  нет, но есть язык и выход; главная показывает `home.title` с именем вошедшего; на ширине 390 px меню открывается
  кнопкой с `aria-label` из `nav.menu` и закрывается после перехода.
- [ ] **Step 2:** `pnpm test:unit apps/web` → FAIL. Реализовать по `home-admin.png`, `phone-home.png`, `phone-menu.png`. → PASS.
- [ ] **Step 3:** Коммит `feat: add app shell and home page`.

---

### Task 9: Сайт: раздел «Пользователи»

**Files:**
- Create: `apps/web/src/features/users/{UsersPage.vue,UsersTable.vue,UsersCards.vue,UserFormDialog.vue,ConfirmDialog.vue,use-users.ts}`
- Test: `apps/web/src/features/users/{use-users,UsersPage}.test.ts`

**Interfaces:**
- Consumes: `createApi`, `ApiError`, `AppShell`.
- Produces: `useUsers(api)`: `{ members, filtered, query, roleFilter, loading, busy, error, load, add, update }`;
  `displayStatus(m: Member): 'active' | 'invited' | 'blocked'`.

- [ ] **Step 1: Написать падающие тесты:**

```ts
it.each([['blocked', true, 'blocked'], ['blocked', false, 'blocked'], ['active', false, 'invited'], ['active', true, 'active']])(…)
it('поиск по имени и email без учёта регистра и пробелов, вместе с фильтром роли', …)
it('в своей строке нет списка ролей и кнопок, есть users.you', …)
it('выбор роли открывает подтверждение; отмена возвращает прежнюю роль и не шлёт запрос', …)
it('подтверждение шлёт role и version', …)
it('блокировка требует подтверждения', …)
it('два быстрых нажатия «Добавить» — один запрос', …)
it('EMAIL_ALREADY_EXISTS показан под полем email, введённое не потеряно', …)
it('VERSION_CONFLICT: показать текст и перечитать список', …)
it('список не загрузился: текст ошибки и кнопка common.retry', …)
it('пустой поиск: users.emptyTitle и сброс фильтров', …)
```

- [ ] **Step 2:** `pnpm test:unit apps/web` → FAIL.
- [ ] **Step 3:** Реализовать по `users.png`, `user-add-error.png`, `user-edit.png`, `role-confirm.png`, `block-confirm.png`,
  `users-empty.png`, `phone-users.png`, `phone-user-edit.png`. Выбор роли — `v-select`. Правила email и имени брать из
  `@plastic/domain`, а не писать заново.
- [ ] **Step 4:** `pnpm test:unit apps/web && pnpm typecheck` → PASS. Открыть сайт с подменённым API на 1280×800 и 390×844
  и сравнить с картинками: ничего не выходит за край, стрелки списков на месте, оба языка помещаются.
- [ ] **Step 5:** Коммит `feat: add user management`.

---

### Task 10: Защита сайта и автоматический выпуск

**Files:**
- Create: `apps/web/vercel.json`, `.github/workflows/ci.yml`, `tooling/release.test.ts`
- Modify: `README.md` (запуск, тесты, выпуск)

**Interfaces:**
- Produces: секреты окружения GitHub `production`: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_API`,
  `VERCEL_PROJECT_ID_WEB`, `MIGRATIONS_DATABASE_URL`. Переменные сайта на Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.

- [ ] **Step 1: Написать падающие тесты** `tooling/release.test.ts`: `/api/:path*` стоит раньше общего правила на
  `/index.html`; в CSP `script-src` равен `'self'`, есть `frame-ancestors 'none'`, `connect-src` содержит только `'self'` и один адрес
  `https://*.supabase.co` конкретного проекта; в `ci.yml` нет `pull_request_target`, а секреты есть только в заданиях
  с `environment: production` и условием `github.ref == 'refs/heads/main'`.
- [ ] **Step 2:** `pnpm test:unit tooling` → FAIL.
- [ ] **Step 3:** `vercel.json`: `git.deploymentEnabled: false`, перенаправления и заголовки. CSP: `default-src 'self'; script-src
  'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' <SUPABASE_URL>;
  object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`. Также `X-Content-Type-Options: nosniff` и
  `Referrer-Policy: strict-origin-when-cross-origin`. Адреса API и Supabase не секретны; до задачи 11 стоят
  `plastic-api.example.com` и `project-ref.supabase.co`.
- [ ] **Step 4:** `ci.yml`: задания `unit` (типы, слои, модульные тесты, сборка) и `db` (`supabase db start`, `pnpm test:db`)
  идут параллельно на `pull_request` и на `main`. Затем только на `main`: `migrate` (`supabase db push --db-url`) → `deploy-api` →
  `deploy-web`. Сайт: `vercel pull`, `vercel build --prod`, `vercel deploy --prebuilt --prod`. API: то же, но вместо
  `vercel build` — `pnpm --filter @plastic/api build`. `concurrency: release` без отмены.
  Права токена GitHub: `contents: read`.
- [ ] **Step 5:** `pnpm test:unit tooling` → PASS. `pnpm build && pnpm --filter @plastic/web preview` с заголовком CSP: в
  консоли браузера нет нарушений CSP.
- [ ] **Step 6:** Коммит `ci: add checks and release pipeline`.

---

### Task 11: Запуск вместе с владельцем проекта

Аккаунты, пароли и секреты вводит владелец. Каждый шаг наружу (отправка в GitHub, выпуск) — после его согласия.

**Files:**
- Modify: `apps/web/vercel.json` (настоящие адреса), `docs/setup.md` (точные команды вместо общего порядка в части 2)

- [ ] **Step 1:** Получить от владельца ссылку на репозиторий, Project URL, publishable key и алгоритм ключа. Если не ES256,
  остановиться и вернуться к шагу 2.5 инструкции.
- [ ] **Step 2:** Дописать часть 2 `docs/setup.md` командами: два проекта Vercel, их переменные, секреты GitHub, пароль для
  `plastic_api` (владелец задаёт его в SQL Editor командой `alter role plastic_api password …` после первой миграции).
  API подключается через пулер, порт 6543, пользователь `plastic_api.<код проекта>`; миграции — порт 5432, пользователь `postgres.<код проекта>`.
- [ ] **Step 3:** Проверить, что в истории git нет секретов и настоящих email. С согласия владельца отправить код в GitHub.
- [ ] **Step 4:** Первый выпуск. `curl https://<сайт>/api/v1/health` → `{"status":"ok"}`, `curl -i https://<сайт>/api/v1/members` → 401.
- [ ] **Step 5:** Владелец добавляет адрес сайта в Supabase и Google, включает хук `app.before_user_created`, запускает команду
  первого администратора.
- [ ] **Step 6: Проверка по FND-2 и FND-13** на телефоне и компьютере: человек из списка входит; посторонний Gmail получает
  отказ, и в Supabase **Authentication → Users** его нет; администратор добавляет второго администратора, меняет роль, блокирует;
  заблокированный теряет доступ со следующего запроса; изменения есть в `app.audit_log`.
- [ ] **Step 7:** Коммит `docs: add launch instructions`. Перечислить владельцу, что осталось до настоящих данных (FND-14).
