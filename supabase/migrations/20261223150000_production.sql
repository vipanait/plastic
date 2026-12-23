-- Учёт производства: справочник, записи по дням, пересчёты склада, переносы из Excel. Правила: PRD-5.
create table app.products (
  id uuid primary key,
  kind text not null check (kind in ('lem', 'raw', 'semi', 'finished', 'waste')),
  name text not null check (length(name) between 1 and 80),
  name_normalized text not null unique,
  line text check (line in ('flexible', 'warna', 'pop_ice')),
  unit text not null check (unit in ('kg', 'pack')),
  kg_per_pack numeric(8, 2) check (kg_per_pack > 0),
  -- Приход этой позиции считается из размеров L.
  is_pp_pack boolean not null default false,
  size_width numeric(6, 2),
  size_thickness numeric(4, 2),
  size_mark text check (size_mark in ('L', 'PP')),
  sort_order integer not null default 0,
  status text not null default 'active' check (status in ('active', 'hidden')),
  version integer not null default 1,
  created_by uuid references app.members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_line check (line is null or kind in ('semi', 'finished')),
  constraint products_weight check ((unit = 'pack') = (kg_per_pack is not null)),
  constraint products_size check (
    (kind = 'lem') = (size_width is not null) and (kind = 'lem' or (size_thickness is null and size_mark is null))
  ),
  constraint products_lem_unit check (kind <> 'lem' or unit = 'kg')
);
create unique index products_one_pp_pack on app.products (is_pp_pack) where is_pp_pack;

create table app.work_days (
  id uuid primary key default gen_random_uuid(),
  work_date date not null unique,
  updated_by uuid references app.members (id),
  updated_at timestamptz not null default now()
);

create table app.day_entries (
  product_id uuid not null references app.products (id),
  work_date date not null references app.work_days (work_date),
  qty_in numeric(12, 2) not null default 0 check (qty_in >= 0),
  -- Часть прихода: вернул покупатель.
  qty_returned numeric(12, 2) not null default 0 check (qty_returned >= 0),
  qty_out numeric(12, 2) not null default 0 check (qty_out >= 0),
  -- Часть расхода: не продажа и не производство.
  qty_out_other numeric(12, 2) not null default 0 check (qty_out_other >= 0),
  out_reason text check (out_reason in ('longsong', 'remelt', 'defect', 'other')),
  in_is_auto boolean not null default false,
  version integer not null default 1,
  updated_by uuid references app.members (id),
  updated_at timestamptz not null default now(),
  primary key (product_id, work_date),
  constraint day_entries_returned check (qty_returned <= qty_in),
  constraint day_entries_out_other check (qty_out_other <= qty_out),
  constraint day_entries_reason check ((qty_out_other > 0) = (out_reason is not null))
);
create index day_entries_date on app.day_entries (work_date);

create table app.stock_counts (
  id uuid primary key,
  product_id uuid not null references app.products (id),
  -- Остаток на конец этого дня.
  count_date date not null,
  qty numeric(12, 2) not null check (qty >= 0),
  note text check (length(note) <= 500),
  source text not null check (source in ('person', 'import')),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  version integer not null default 1,
  created_by uuid references app.members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index stock_counts_active on app.stock_counts (product_id, count_date) where status = 'active';

create table app.imports (
  id uuid primary key,
  created_at timestamptz not null default now(),
  last_date date not null,
  checksums jsonb not null,
  entry_count integer not null
);

alter table app.products enable row level security;
alter table app.work_days enable row level security;
alter table app.day_entries enable row level security;
alter table app.stock_counts enable row level security;
alter table app.imports enable row level security;

grant select, insert, update on app.products, app.work_days, app.day_entries, app.stock_counts to plastic_api;
grant select on app.imports to plastic_api;

create policy api_read on app.products for select to plastic_api using (true);
create policy api_add on app.products for insert to plastic_api with check (true);
create policy api_change on app.products for update to plastic_api using (true) with check (true);
create policy api_read on app.work_days for select to plastic_api using (true);
create policy api_add on app.work_days for insert to plastic_api with check (true);
create policy api_change on app.work_days for update to plastic_api using (true) with check (true);
create policy api_read on app.day_entries for select to plastic_api using (true);
create policy api_add on app.day_entries for insert to plastic_api with check (true);
create policy api_change on app.day_entries for update to plastic_api using (true) with check (true);
create policy api_read on app.stock_counts for select to plastic_api using (true);
create policy api_add on app.stock_counts for insert to plastic_api with check (true);
create policy api_change on app.stock_counts for update to plastic_api using (true) with check (true);
create policy api_read on app.imports for select to plastic_api using (true);
