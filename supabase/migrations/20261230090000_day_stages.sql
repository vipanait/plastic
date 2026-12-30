-- Отметки этапов дня: PRD-16. Прежний код таблицу не читает, поэтому работает как раньше.
create table app.day_stages (
  work_date date not null references app.work_days (work_date),
  stage text not null check (stage in ('roll', 'sablon', 'lem', 'raw', 'goods')),
  -- done — внесено всё, none — работы не было, пусто — отметку сняли.
  mark text check (mark in ('done', 'none')),
  updated_by uuid not null references app.members (id),
  updated_at timestamptz not null default now(),
  primary key (work_date, stage)
);

alter table app.day_stages enable row level security;
grant select, insert, update on app.day_stages to plastic_api;
create policy api_read on app.day_stages for select to plastic_api using (true);
create policy api_add on app.day_stages for insert to plastic_api with check (true);
create policy api_change on app.day_stages for update to plastic_api using (true) with check (true);

-- Расход краски и растворителя на печать за день. Остаток фабрика не ведёт, поэтому это не позиции.
alter table app.work_days
  add column ink_kg numeric(12, 2) not null default 0 check (ink_kg >= 0),
  add column thinner_l numeric(12, 2) not null default 0 check (thinner_l >= 0);

-- Рулоны с печатью: готовая продукция линии pp. Прежний код таких позиций не заводит, а прочитать может.
alter table app.products
  drop constraint products_line,
  add constraint products_line check (line is null or case when line = 'pp' then kind in ('raw', 'finished', 'waste') else kind in ('semi', 'finished') end);

-- Учёт Roll PP уже загружен без этой позиции. В пустой базе её заведёт перенос из Excel.
insert into app.products (id, kind, line, name, name_normalized, unit, sort_order)
select gen_random_uuid(), 'finished', 'pp', 'HASIL SABLON', 'HASIL SABLON', 'kg', 1
where exists (select 1 from app.products where line = 'pp')
on conflict (name_normalized) do nothing;
