# Учёт работы фабрики

Сайт и API для фабрики по переработке пластика. Сейчас есть вход через Google по списку, роли,
разделы «Пользователи» и «Продукция», перенос данных из Excel. Дальше — форма дня и отчёты.

- Что и почему: [спецификация](docs/superpowers/specs/2026-12-22-foundation-design.md) входа и ролей,
  [спецификация](docs/superpowers/specs/2026-12-23-production-design.md) учёта производства
- Настройка сервисов: [инструкция](docs/setup.md)

## Запуск на своём компьютере

Нужны [pnpm](https://pnpm.io/installation) и Docker. Node 24 pnpm скачает сам.

```bash
pnpm install
pnpm exec supabase db start
```

Проверки:

```bash
pnpm typecheck && pnpm lint:layers && pnpm test:unit && pnpm test:db
```

## Выпуск

Публикует только GitHub Actions ([ci.yml](.github/workflows/ci.yml)) после попадания кода в `main`: проверки → миграции базы →
API → сайт. Если шаг не прошёл, следующие не выполняются. Чужие pull request проверяются без доступа к секретам.

Адреса API и Supabase для сайта записаны в [vercel.json](apps/web/vercel.json).

Репозиторий публичный. Не добавляйте сюда пароли, ключи, email сотрудников и файлы Excel.
