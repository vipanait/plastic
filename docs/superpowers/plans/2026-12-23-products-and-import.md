# Справочник и перенос из Excel: план первого выпуска

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** менеджер и администратор ведут справочник продукции, а владелец проекта одной командой переносит данные Excel в базу.

**Architecture:** новый контекст `production` в каждом слое по образцу `access`. Формулы и правила лежат в `packages/domain`.
Перенос: чтение файлов (инфраструктура) → чистый план загрузки (прикладной слой) → запись одной транзакцией со сверкой.

**Tech Stack:** TypeScript 6.0.3, decimal.js 10.6.0 (домен), exceljs 4.4.0 (только команда и тесты, в сборку API не попадает), Drizzle,
Hono, Zod, Vue 3, Vuetify.

**Spec:** `docs/superpowers/specs/2026-12-23-production-design.md`. Этот план закрывает выпуск 1 из PRD-3: PRD-5, остаток из
PRD-6, чтение чисел из PRD-7, раздел «Продукция» из PRD-9, маршруты `/v1/products`, PRD-11. Форма дня, история, отчёты,
выгрузка и пересчёты через сайт — выпуски 2 и 3.

## Global Constraints

- Репозиторий публичный: никаких файлов Excel, объёмов фабрики, имён покупателей, ключей и email, в том числе в тестах.
- Количества — `numeric(12,2)`, в API строками; расчёты — `decimal.js`.
- Одна новая миграция; она работает и со старым кодом. Выпущенную не правим.
- RLS на всех таблицах. Роль API: чтение, добавление, изменение, без удаления. `imports` — только чтение. `anon` и `authenticated` — ничего.
- Справочник: только `manager` и `admin`.
- Интерфейс только на `id` и `en`, стандартные компоненты Vuetify, кнопки не ниже 44 px.
- Допуск сверки остатков с Excel: 0,05.

## Review Focus

1. Кириллическая «х», `*`, лишние пробелы и запятая в размере дают ту же позицию, а не новую (задачи 1 и 5).
2. Файл без сохранённых результатов формул: перенос останавливается с объяснением, а не создаёт нулевые остатки (задача 5).
3. Два менеджера одновременно добавляют одно название: второй видит «уже есть», а не ошибку сервера (задача 3).
4. Вес `5,35` с запятой в форме продукции сохраняется как 5.35 (задачи 1 и 4).
5. Ошибка посреди загрузки оставляет в базе прежние данные целиком (задача 6).

## Файлы

| Файл | За что отвечает |
|---|---|
| `packages/domain/src/production/errors.ts` | `ProductionError`, коды |
| `packages/domain/src/production/quantity.ts` | чтение числа, введённого человеком |
| `packages/domain/src/production/size.ts` | разбор и код размера |
| `packages/domain/src/production/product.ts` | позиция справочника и её правила |
| `packages/domain/src/production/balance.ts` | формула остатка |
| `packages/domain/test-data/balance.json` | общие примеры остатка для домена и SQL |
| `supabase/migrations/20261223150000_production.sql` | таблицы, права, политики |
| `apps/api/src/application/production/*` | сценарии справочника, порты |
| `apps/api/src/application/production/import/*` | таблица позиций, построение плана загрузки, отчёт |
| `apps/api/src/infrastructure/db/{product-repository,balances,audit-log,production-unit-of-work,import-store}.ts` | база |
| `apps/api/src/infrastructure/excel/read-workbook.ts` | чтение файла |
| `apps/api/src/presentation/product-routes.ts`, `packages/contracts/src/production.ts` | API |
| `apps/api/scripts/import-excel.ts` | команда |
| `apps/web/src/features/products/*` | раздел «Продукция» |

---

### Task 1: Правила в домене

**Files:** create `packages/domain/src/production/{errors,quantity,size,product,balance}.ts` и тесты рядом, `packages/domain/test-data/balance.json`; modify `packages/domain/src/index.ts`, `packages/domain/package.json` (decimal.js 10.6.0).

**Interfaces — Produces:**

```ts
type ProductionErrorCode = 'INVALID_QUANTITY' | 'INVALID_SIZE' | 'INVALID_PRODUCT_NAME' | 'INVALID_PRODUCT'
  | 'PRODUCT_HAS_ENTRIES' | 'PRODUCT_HAS_BALANCE'
class ProductionError extends Error { code; field?: string }
parseQuantity(raw: string): string                       // каноническая запись: '36.3'
interface Size { name: string; width: string; height: string; thickness: string | null; mark: 'L' | 'PP' | null }
parseSize(raw: string): Size
sizeCode(size: Pick<Size, 'width' | 'thickness'>): string
compareSizes(a: Size, b: Size): number
kinds = ['raw','semi','finished','waste','lem']; lines = ['flexible','warna','pop_ice']; units = ['kg','pack']
interface ProductDetails { kind; name; line: ProductLine | null; unit; kgPerPack: string | null }
class Product { static create(id, details, { sortOrder, createdBy, isPpPack? }); static restore(state); state;
  edit(change: Partial<ProductDetails>, hasEntries: boolean): void; hide(balance: Decimal): void; show(): void }
compareProducts(a: ProductState, b: ProductState): number // по kind, sortOrder; размеры — по compareSizes
interface Movement { date: string; in: string; out: string }   interface StockCount { date: string; qty: string }
balanceAt(date: string, counts: StockCount[], movements: Movement[]): Decimal
```

- [ ] Тесты чисел: `'36,3'`→`'36.3'`; `'36.3'`→`'36.3'`; `'1.500'`→`'1500'`; `'1,500'`→`'1500'`; `'1.234,5'`→`'1234.5'`; `'1.234.567'`→`'1234567'`; `' 25 '`→`'25'`; `'007'`→`'7'`; ошибка `INVALID_QUANTITY`: `''`, `'-1'`, `'0.125'`, `'1.2345'`, `'1,2,3'`, `'abc'`, `'1e3'`, `'99999999999'`.
- [ ] Тесты размеров: `'10x20'`, `'10Х20'` (кириллица), `'10*20'`, `' 10 X 20 '` → `10X20`, код `103`; `'9X24X0,4'` → `9X24X0.4`, код `94`; `10X20X0.8` → `108`; `10X10X0.10` → `10X10X0.1`, код `101`; `'35X37  l'` → `35X37 L`, mark `L`, код `353`; `'10X30PP'` → `10X30 PP`; `INVALID_SIZE`: `'10'`, `'10X'`, `'AX20'`, `'10X20X8'`, `'10X20 M'`, `'0X20'`. Порядок: `6X13`, `6X15`, `6X15 L`, `10X12`.
- [ ] Тесты позиции: `line` допустима только у `semi` и `finished`; `kgPerPack` нужен больше нуля при `pack` и пуст при `kg`; размер — всегда `kg`, без линии, имя каноническое; пустое и длиннее 80 — `INVALID_PRODUCT_NAME`; пробелы внутри схлопываются; `edit` при `hasEntries` отвергает смену `kind`, `line`, `unit`, `kgPerPack` (`PRODUCT_HAS_ENTRIES`), разрешает имя, у размера — только если ширина, толщина и пометка прежние; то же значение изменением не считается; `hide` с ненулевым остатком — `PRODUCT_HAS_BALANCE`.
- [ ] Примеры `balance.json` (`name, date, counts, movements, expected`): нет ничего → 0; приход и расход; пересчёт позже даты не влияет; пересчёт в тот же день заменяет движение дня; запись задним числом до пересчёта не меняет остаток после; два пересчёта — действует последний; десятые складываются точно (0.1 + 0.2 = 0.3).
- [ ] Запустить: `pnpm exec vitest run --project unit packages/domain` — сначала падает, после реализации проходит.
- [ ] Commit `feat: production domain rules`.

### Task 2: Таблицы и права

**Files:** create `supabase/migrations/20261223150000_production.sql`, `apps/api/test/db/production.db.test.ts`, `apps/api/src/infrastructure/db/balances.ts`; modify `apps/api/src/infrastructure/db/schema.ts`, `apps/api/test/db/{helpers,schema.db.test,permissions.db.test}.ts`.

**Interfaces — Produces:** таблицы Drizzle `products`, `workDays`, `dayEntries`, `stockCounts`, `imports`; `balancesAt(tx: Tx, options?: { date?: string; productIds?: string[] }): Promise<Map<string, string>>`; тестовые `insertProduct(values?)`, `insertEntry(values)`, `insertCount(values)`.

Поля — PRD-5. Проверки базы: `line` только у `semi`/`finished`; `kg_per_pack > 0` ровно у `pack`; `size_*` только у `lem`, `size_width` там обязателен; одна строка с `is_pp_pack`; количества ≥ 0; `qty_returned ≤ qty_in`; `qty_out_other ≤ qty_out`; `out_reason` заполнена ровно тогда, когда `qty_out_other > 0`. Индексы: `day_entries (work_date)`; уникальные пары из PRD-5.

- [ ] Тесты: каждая проверка базы даёт `23514` или `23505`; роль API не удаляет строки учёта и не пишет в `imports` (`42501`); `anon`, `authenticated` не читают ни одну таблицу; RLS на всех семи; `balancesAt` на всех примерах `balance.json` совпадает с ожидаемым; отменённый пересчёт не учитывается.
- [ ] `pnpm exec supabase db reset`, затем `pnpm test:db`.
- [ ] Commit `feat: production tables`.

### Task 3: API справочника

**Files:** create `packages/contracts/src/production.ts`, `apps/api/src/application/production/{ports,product-dto,list-products,add-product,update-product}.ts`, `apps/api/src/infrastructure/db/{audit-log,product-repository,production-unit-of-work}.ts`, `apps/api/src/presentation/product-routes.ts`, `apps/api/test/http/products.db.test.ts`; modify контракты ошибок, `errors.ts` (два), `unit-of-work.ts`, `app.ts`, `composition.ts`, `write-openapi.ts`, `openapi.json`, `app.test.ts`, `api.db.test.ts`.

**Interfaces — Produces:**

```ts
Product = { id, kind, name, line, unit, kg_per_pack: string | null, size_code: string | null, status: 'active' | 'hidden',
  is_pp_pack: boolean, has_entries: boolean, version }
GET /v1/products → { products: Product[] }               // активные и скрытые, в порядке формы
POST /v1/products { kind, name, line?, unit?, kg_per_pack? } → 201 Product
PATCH /v1/products/{id} { version, name?, kind?, line?, unit?, kg_per_pack?, status? } → Product
```

Новые коды ошибок: коды домена (400; `PRODUCT_HAS_ENTRIES`, `PRODUCT_HAS_BALANCE` — 409), `PRODUCT_ALREADY_EXISTS` 409, `PRODUCT_NOT_FOUND` 404. Правка блокирует строку позиции до конца транзакции. Журнал: `product.added`, `product.updated`.

- [ ] Тесты: роли; порядок списка; добавление размера `10x20` → `10X20`, `size_code` `103`; `kg_per_pack` `5.35`; повтор названия в другом регистре → 409 с полем `name`; два одновременных добавления → ровно одно 201 и одно 409; правка с устаревшей версией → `VERSION_CONFLICT`; смена веса при записях → 409; переименование при записях проходит; скрыть с остатком → 409, без остатка — можно, вернуть — можно; журнал хранит «было» и «стало» и автора.
- [ ] `pnpm --filter @plastic/api openapi`, `pnpm test:unit`, `pnpm test:db`.
- [ ] Commit `feat: product catalogue api`.

### Task 4: Раздел «Продукция»

**Files:** create `apps/web/src/features/products/{ProductsPage,ProductFormDialog}.vue`, `use-products.ts`, `ProductsPage.test.ts`; modify `router.ts`, `AppShell.vue` и тест, `api-client.ts`, `en.json`, `id.json`.

Меню видят `manager` («Главная», «Продукция») и `admin` (ещё «Пользователи»). `meta.role` становится `meta.roles`. Поиск понимает запись размера как в PRD-9. По 50 позиций на странице. Фильтр по разделу, переключатель «Показать скрытые».

- [ ] Тесты: меню каждой роли; работник с `/products` уходит на главную; поиск `10х20` находит `10X20`; скрытые видны только с переключателем; добавление размера шлёт только `kind` и `name` и показывает код до отправки; вес `5,35` уходит как `5.35`; у позиции с записями поля раздела, линии, единицы и веса закрыты; `PRODUCT_ALREADY_EXISTS` под полем названия; скрыть и вернуть; `VERSION_CONFLICT` перечитывает список; ключи `id` и `en` совпадают.
- [ ] `pnpm typecheck`, `pnpm test:unit`; посмотреть экраны в браузере на телефоне и компьютере.
- [ ] Commit `feat: product catalogue page`.

### Task 5: Чтение Excel и план загрузки

**Files:** create `apps/api/src/infrastructure/excel/read-workbook.ts`, `apps/api/src/application/production/import/{sheets,jenis-barang,build-plan,report}.ts`, тесты рядом, `apps/api/test/excel/make-workbook.ts`; modify `apps/api/package.json` (exceljs 4.4.0 в devDependencies).

**Interfaces — Produces:**

```ts
type SheetKind = 'jenis' | 'lem'
interface SheetDay { in: number; out: number; balance: number | null }
interface SheetRow { row: number; name: string; opening: number; days: Map<string, SheetDay> }
interface Sheet { file: string; title: string; kind: SheetKind; dates: string[]; rows: SheetRow[]; notes: string[] }
readWorkbook(path: string): Promise<Sheet[]>             // вид определяется по A1: JENIS BARANG или UKURAN M.LEM
class ImportProblem extends Error {}                     // текст для человека, с листом и ячейкой
interface ImportPlan { products: ProductState[]; entries: PlannedEntry[]; counts: PlannedCount[]; lastDate: string; report: ImportReport }
buildPlan(sheets: Sheet[], newId?: () => string): ImportPlan
formatReport(report: ImportReport): string
```

Правила — PRD-11, пункты 1–11. Строка позиции: текст в колонке A, не начинается с TOTAL; формулы и ошибки вместо названия пропускаются. Заметки: текст под таблицей в колонках дней.

- [ ] Тесты чтения на файлах, созданных в тесте: даты, приход, расход, результат формулы остатка; TOTAL, `#REF!`, боковая таблица и колонка без даты пропущены; заметка найдена; текст или минус в числе → `ImportProblem` с адресом `NOVEMBER!D5`; остаток без сохранённого результата → `ImportProblem`; чужой A1 → `ImportProblem`.
- [ ] Тесты плана, по одному на каждый пункт 2–9 и 11: одна дата на двух листах; расхождение на них; `HTAM`, кириллица, `12X27X0.8`; одинаковые строки складываются; начальный остаток; пересчёт внутри листа и на границе листов; незнакомая позиция; `in_is_auto` у PP PACK; пропавшая позиция с остатком и без; скрытие; два файла за два года подряд.
- [ ] Commit `feat: read factory workbooks`.

### Task 6: Команда переноса

**Files:** create `apps/api/src/infrastructure/db/import-store.ts`, `apps/api/scripts/import-excel.ts`, `apps/api/test/scripts/import-excel.db.test.ts`; modify `apps/api/package.json`, `docs/setup.md`.

**Interfaces — Consumes:** `readWorkbook`, `buildPlan`, `formatReport`, `balancesAt`. **Produces:**
`countPersonData(tx): Promise<{ entries; products; counts }>`, `replaceProduction(db, plan, checksums): Promise<void>`.

Запуск: `pnpm --filter @plastic/api import-excel --jenis <файл> --mesin-lem <файл> [--replace]`, оба параметра можно повторять. Строка подключения: `MIGRATIONS_DATABASE_URL` или скрытый ввод. Подтверждение — слово `replace`. После вставки, до фиксации, остатки из SQL и суммы по месяцам сверяются с планом; расхождение откатывает всё.

- [ ] Тесты: пробный запуск не требует базы и ничего не пишет; `--replace` загружает, повтор даёт те же данные; люди и журнал на месте; данные, введённые людьми, без слова `replace` не удаляются; сбой посреди загрузки оставляет прежние данные; пароль и текст ошибки базы не выводятся; незнакомая позиция — код 1 и понятный текст.
- [ ] Пробный запуск и загрузка настоящих файлов в локальную базу; остатки каждой позиции на последний день сверить с Excel отдельным скриптом вне репозитория.
- [ ] Раздел в `docs/setup.md`: как скачать файлы, пробный запуск, загрузка, повтор.
- [ ] Commit `feat: repeatable excel import`.

### Task 7: Проверка выпуска

- [ ] Все команды из `AGENTS.md`, сборка сайта и API.
- [ ] Ревью ветки свежим агентом, исправления.
- [ ] Pull request. Merge — после согласия заказчика. После выпуска владелец запускает перенос на рабочей базе.
