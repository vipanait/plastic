# Настройка сервисов: пошаговая инструкция

- **Что это:** как завести GitHub, Supabase, Google и Vercel для первой версии.
- **Для кого:** владелец проекта. Аккаунты личные, все шаги выполняете вы.
- **Почему настроено именно так:** [спецификация](superpowers/specs/2026-12-22-foundation-design.md).
- Названия пунктов меню сверены с документацией 22.12.2026. Если кнопка называется иначе, ищите ближайшую по смыслу.

**Часть 1** — аккаунты и настройки сервисов. **Часть 2** — запуск: после неё откроется сайт и заработает вход.

## Правило про секреты

Пароли и ключи храните в менеджере паролей. Не отправляйте их в чат и не сохраняйте в файлы проекта.

| Значение | Секрет? | Откуда | Куда попадёт |
|---|---|---|---|
| Project URL Supabase | нет | шаг 2 | настройки сайта и API |
| Publishable key (`sb_publishable_…`) | нет | шаг 2 | настройки сайта и API |
| Пароль базы | **да** | шаг 2 | секреты GitHub |
| Пароль роли `plastic_api` | **да** | шаг 6 | настройки API в Vercel |
| Client ID Google | нет | шаг 3 | Supabase |
| Client Secret Google | **да** | шаг 3 | Supabase |
| Токен Vercel | **да** | шаг 7 | секреты GitHub |

Ключ `sb_secret_…` нам не нужен. Он обходит все проверки доступа, никуда его не копируйте.

---

# Часть 1. Аккаунты

## Шаг 1. GitHub

1. Войдите на [github.com](https://github.com) и включите двухфакторную защиту: **Settings → Password and authentication**.
2. Нажмите **New repository**. Владелец — ваш личный аккаунт, не организация: иначе
   после закрытия репозитория бесплатный Vercel [перестанет его публиковать](https://vercel.com/docs/git).
3. Имя, например `plastic`. Тип **Public**, закрыть можно в любой момент. README, `.gitignore` и лицензию не
   добавляйте.

Репозиторий видят все, а скопированное останется у людей и после закрытия. Поэтому не загружайте туда пароли, ключи,
email сотрудников и файлы Excel фабрики.

**Готово, если** открылась страница пустого репозитория.

## Шаг 2. Supabase: база и вход

1. Зарегистрируйтесь на [supabase.com](https://supabase.com) и нажмите **New project**.
2. Заполните:
   - имя, например `plastic`;
   - пароль базы: сгенерируйте длинный из букв и цифр, сохраните в менеджере паролей;
   - регион: вместо `Auto` нажмите **Need a specific region?** и выберите **Southeast Asia (Singapore)**. Проверьте дважды, позже его просто так не сменить;
   - тариф: **Free**.
   - **Enable Data API:** снимите галочку. Наш сайт ходит в базу только через свой API. Если проект уже создан, то же
     самое выключается в **Integrations → Data API**.
3. Дождитесь создания проекта.
4. Откройте **Settings → API Keys** и скопируйте publishable key. Project URL имеет вид
   `https://<код проекта>.supabase.co`, он есть в окне **Connect**.
5. Откройте **Settings → JWT Keys**. У текущего ключа (current) должен быть алгоритм **ES256**. Если там
   HS256 (Legacy), нажмите **Migrate JWT secret**, затем **Rotate keys**.
6. Откройте **Authentication → Providers**. Выключите **Email**. Убедитесь, что анонимный вход и ручная привязка
   аккаунтов (manual linking) выключены.
7. Откройте **Google** в том же списке и скопируйте **Callback URL**. Страницу не закрывайте, она нужна в шаге 3.

**Готово, если** проект активен, Data API выключен, у вас есть Project URL, publishable key и Callback URL.

## Шаг 3. Google: кнопка «Войти через Google»

1. Откройте [console.cloud.google.com](https://console.cloud.google.com), создайте проект, например `plastic`.
2. Найдите раздел **Google Auth Platform** и пройдите начальную настройку:
   - **Branding:** название приложения, которое увидят сотрудники, и email поддержки;
   - **Audience:** **External**, иначе обычные Gmail не войдут;
   - **Data Access:** только `openid`, `userinfo.email` и `userinfo.profile`. Ничего другого не добавляйте: лишние
     разрешения потребуют долгой проверки Google.
3. Откройте **Clients → Create client**, тип **Web application**.
   - **Authorized JavaScript origins:** `http://localhost:5173`. Адрес сайта добавим в части 2.
   - **Authorized redirect URIs:** Callback URL из шага 2. Второй строкой `http://127.0.0.1:54321/auth/v1/callback`
     для разработки на вашем компьютере.
4. Нажмите **Create**. Сразу сохраните Client ID и Client Secret в менеджере паролей.
5. Вернитесь на страницу Google в Supabase, вставьте Client ID и Client Secret, включите провайдера и сохраните.
6. В Google откройте **Audience** и нажмите **Publish app**. Кнопка включится, когда на странице **Branding** заполнены
   адрес сайта `https://tsa-app.vercel.app` и политика `https://tsa-app.vercel.app/privacy`. До этого добавляйте людей в **Test users**. Без публикации войдут
   [только тестовые пользователи, до 100](https://support.google.com/cloud/answer/15549945).

На экране входа Google может показывать адрес Supabase вместо названия приложения. Для показа названия Google просит
[отдельно подтвердить бренд](https://support.google.com/cloud/answer/13463073). Для беты это необязательно.

**Готово, если** в Supabase провайдер Google включён, а в Google статус приложения — In production.

## Шаг 4. Vercel

1. Зарегистрируйтесь на [vercel.com](https://vercel.com) личным аккаунтом, тариф **Hobby**.
2. В настройках аккаунта найдите разрешение использовать ваши данные для обучения моделей и отключите его. По
   [условиям, раздел 3](https://vercel.com/legal/terms), на бесплатном тарифе оно действует по умолчанию. Если
   переключателя на Hobby нет, напишите мне: решим до загрузки кода.
3. Проекты пока не создавайте и репозиторий не подключайте. Это делается в части 2: код публикует GitHub Actions, а не
   сам Vercel.

**Сделано 22.12.2026:** проекты созданы в личной команде владельца на платном тарифе **Pro**. Ограничения Hobby на
коммерческое использование к нам не относятся.

## Что прислать после части 1

В чат можно прислать только это:
- ссылку на репозиторий GitHub;
- Project URL и publishable key Supabase;
- алгоритм ключа из шага 2.5;
- «шаги 1–4 готовы» или место, где застряли.

---

# Часть 2. Запуск

Код готов. Команды выполняйте в папке проекта. Токены и пароли вводите сами, в чат их не отправляйте.

## Шаг 5. Проекты Vercel

1. Войдите:

   ```bash
   pnpm dlx vercel@69.6.0 login
   ```

2. Создайте проект для API. На вопросы отвечайте так: проект новый, имя `plastic-api`, папка `./`, настройки не менять,
   репозиторий не подключать:

   ```bash
   pnpm dlx vercel@69.6.0 link --cwd apps/api
   ```

3. Так же создайте проект для сайта, имя `plastic`:

   ```bash
   pnpm dlx vercel@69.6.0 link --cwd apps/web
   ```

4. В обоих проектах на vercel.com откройте **Settings → Environment Variables** и добавьте переменные для окружения
   **Production**:

   | Проект | Переменная | Значение |
   |---|---|---|
   | `plastic-api` | `SUPABASE_URL` | Project URL |
   | `plastic-api` | `SUPABASE_PUBLISHABLE_KEY` | publishable key |
   | `plastic-api` | `DATABASE_URL` | строка из шага 6, отметьте её как **Sensitive** |
   | `plastic` | `VITE_SUPABASE_URL` | Project URL |
   | `plastic` | `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key |

**Сделано 22.12.2026**, кроме `DATABASE_URL`. Сайт: `https://tsa-app.vercel.app`, API: `https://tsa-api.vercel.app`.
Адреса записаны в `apps/web/vercel.json`.

## Шаг 6. Две строки подключения к базе

У API своя роль `plastic_api` с урезанными правами, у миграций — главная роль. Придумайте для `plastic_api` отдельный
длинный пароль **только из букв и цифр** и сохраните в менеджере паролей.

В Supabase нажмите **Connect** и скопируйте строки:

| Для чего | Какую строку взять | Что заменить |
|---|---|---|
| `DATABASE_URL` в Vercel | **Transaction pooler**, порт 6543 | `postgres.<код>` на `plastic_api.<код>`, пароль — новый |
| `MIGRATIONS_DATABASE_URL` в GitHub | **Session pooler**, порт 5432 | только `[YOUR-PASSWORD]` на пароль базы из шага 2 |

В обеих строках после `@` должен стоять адрес `….pooler.supabase.com`. **Direct connection** (`db.<код>.supabase.co`) не
подходит, хотя порт у неё тоже 5432: серверы GitHub до него не достают. Новое значение в Vercel начинает действовать
только со следующего выпуска.

## Шаг 7. Секреты GitHub

1. На vercel.com в настройках аккаунта откройте **Tokens** и создайте токен со сроком действия, например 90 дней.
2. В репозитории откройте **Settings → Environments → New environment**, имя `production`.
3. В **Deployment branches and tags** выберите **Selected branches and tags** и добавьте `main`. Так секреты недоступны
   другим веткам.
4. Там же добавьте секреты (**Add environment secret**). Три номера `VERCEL_…ID` уже добавлены:

   | Секрет | Откуда |
   |---|---|
   | `MIGRATIONS_DATABASE_URL` | шаг 6 |
   | `VERCEL_TOKEN` | пункт 1 |
   | `VERCEL_ORG_ID` | `orgId` в файле `apps/api/.vercel/project.json` |
   | `VERCEL_PROJECT_ID_API` | `projectId` в файле `apps/api/.vercel/project.json` |
   | `VERCEL_PROJECT_ID_WEB` | `projectId` в файле `apps/web/.vercel/project.json` |

## Шаг 8. Первый выпуск

Код попадает в ветку `main`, дальше GitHub Actions сам прогоняет проверки, создаёт таблицы, публикует API и сайт. Ход
виден в репозитории на вкладке **Actions**.

Когда шаг `migrate` пройдёт, задайте роли пароль из шага 6. В Supabase откройте **SQL Editor**, выполните запрос со своим
паролем и удалите запрос из списка сохранённых:

```sql
alter role plastic_api password 'ПАРОЛЬ_ИЗ_ШАГА_6';
```

**Готово, если** `https://<сайт>/api/v1/health` показывает `{"status":"ok"}`, а сайт — страницу входа.

После первого выпуска закройте прямой пуш в `main`: **Settings → Rules → Rulesets → New branch ruleset**, цель —
ветка по умолчанию, список исключений пустой. Включите **Restrict deletions**, **Block force pushes**, **Require a pull
request before merging** (одобрений 0: свой pull request одобрить нельзя) и **Require status checks to pass** с
проверками `unit` и `db`. В приватном репозитории правило действует только на платном тарифе GitHub.

**Сделано 22.12.2026**, правило называется `main`.

## Шаг 9. Вход

1. Supabase, **Authentication → URL Configuration**: **Site URL** — `https://<сайт>`, в **Redirect URLs** —
   `https://<сайт>/auth/callback`.
2. Google, **Clients**: в **Authorized JavaScript origins** добавьте `https://<сайт>`.
3. Supabase, **Authentication → Hooks**: включите **Before User Created**, тип Postgres, схема `app`, функция
   `before_user_created`. До этого посторонний с Gmail может создать пустой аккаунт, но данных не увидит: доступ
   проверяет ещё и API.
4. Добавьте себя первым администратором. Команда спросит строку `DATABASE_URL` из шага 6, ввод не виден:

   ```bash
   pnpm --filter @plastic/api add-first-admin --email ВАШ_EMAIL --name "ВАШЕ ИМЯ"
   ```

5. Войдите на сайт и в разделе «Пользователи» добавьте второго администратора. Если первый потеряет доступ, второй его
   вернёт.

## Шаг 10. Проверка

- Вы входите с телефона и с компьютера.
- Посторонний Gmail получает отказ, и в Supabase, **Authentication → Users**, его нет.
- Заблокированный человек теряет доступ при следующем действии.

## Если что-то не получается

| Что видите | Вероятная причина |
|---|---|
| Google: `redirect_uri_mismatch` | Callback URL в Google отличается от показанного в Supabase, хотя бы одним символом |
| Google: доступ заблокирован, приложение тестируется | Не нажата кнопка **Publish app** (шаг 3.6) |
| После входа открывается не тот адрес | Адрес сайта не добавлен в **Redirect URLs** |
| Сайт после входа: «Server error» | API не подключился к базе: проверьте `DATABASE_URL` в Vercel (шаг 6) и пароль роли (шаг 8). Код ошибки — в журнале проекта `plastic-api` |
| Выпуск упал на `migrate` с `ECONNREFUSED` | В `MIGRATIONS_DATABASE_URL` строка Direct connection вместо Session pooler |
| Выпуск упал на `deploy-api` или `deploy-web` через несколько месяцев | Истёк токен Vercel, создайте новый (шаг 7) |
| Supabase: проект приостановлен | На бесплатном тарифе проект [засыпает при низкой активности](https://supabase.com/docs/guides/platform/free-project-pausing), восстановите его в панели |
