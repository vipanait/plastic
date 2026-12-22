-- Доступ: люди, журнал, хук регистрации. Правила: спецификация, FND-7 и FND-8.
create schema app;

create table app.members (
  id uuid primary key,
  email text not null check (length(email) between 3 and 254),
  email_normalized text not null unique,
  full_name text not null check (length(full_name) between 1 and 120),
  role text not null check (role in ('worker', 'manager', 'admin')),
  status text not null default 'active' check (status in ('active', 'blocked')),
  auth_user_id uuid unique,
  locale text check (locale in ('id', 'en')),
  version integer not null default 1,
  created_by uuid references app.members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.audit_log (
  id bigint generated always as identity primary key,
  actor_kind text not null check (actor_kind in ('member', 'system')),
  actor_id uuid references app.members (id),
  action text not null,
  entity text not null,
  entity_id uuid not null,
  before jsonb,
  after jsonb not null,
  created_at timestamptz not null default now(),
  constraint audit_log_actor check ((actor_kind = 'system') = (actor_id is null))
);

create index audit_log_entity on app.audit_log (entity, entity_id, id);

-- То же правило, что Email в packages/domain. Общие примеры: packages/domain/test-data/normalize-email.json.
create function app.normalize_email(raw text) returns text
language sql immutable security invoker set search_path = ''
as $$
  select case
    when split_part(value, '@', 2) = 'gmail.com'
      then replace(split_part(split_part(value, '@', 1), '+', 1), '.', '') || '@gmail.com'
    else value
  end
  from (select lower(btrim(raw)) as value) as trimmed
$$;

-- Supabase вызывает функцию до создания аккаунта. Отказ: аккаунт не создаётся.
create function app.before_user_created(event jsonb) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if exists (
    select 1 from app.members
    where email_normalized = app.normalize_email(event -> 'user' ->> 'email') and status = 'active'
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'ACCESS_NOT_ALLOWED'));
end
$$;

-- Роль API. Пароль задаёт владелец проекта вне репозитория: docs/setup.md.
do $$
begin
  if not exists (select from pg_roles where rolname = 'plastic_api') then
    create role plastic_api login noinherit;
  end if;
end
$$;

alter table app.members enable row level security;
alter table app.audit_log enable row level security;

grant usage on schema app to plastic_api, supabase_auth_admin;

grant select, insert, update on app.members to plastic_api;
create policy api_read on app.members for select to plastic_api using (true);
create policy api_add on app.members for insert to plastic_api with check (true);
create policy api_change on app.members for update to plastic_api using (true) with check (true);

grant select, insert on app.audit_log to plastic_api;
create policy api_read on app.audit_log for select to plastic_api using (true);
create policy api_add on app.audit_log for insert to plastic_api with check (true);

grant select on app.members to supabase_auth_admin;
create policy signup_hook_read on app.members for select to supabase_auth_admin using (true);

revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on all functions in schema app to supabase_auth_admin;
