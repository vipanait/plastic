-- Рулоны PP, сырьё и отходы их производства: PRD-15. Прежний код таких позиций не создаёт, поэтому работает и с новыми правилами.
alter table app.products
  drop constraint products_kind_check,
  drop constraint products_line_check,
  drop constraint products_line,
  drop constraint products_size,
  drop constraint products_lem_unit,
  add constraint products_kind_check check (kind in ('lem', 'raw', 'semi', 'finished', 'waste', 'roll')),
  add constraint products_line_check check (line in ('flexible', 'warna', 'pop_ice', 'pp')),
  -- Линия pp бывает только у сырья и отходов, остальные линии — только у заготовок и готовой продукции.
  add constraint products_line check (line is null or case when line = 'pp' then kind in ('raw', 'waste') else kind in ('semi', 'finished') end),
  add constraint products_size check (
    (kind in ('lem', 'roll')) = (size_width is not null)
    and (kind in ('lem', 'roll') or size_thickness is null)
    and (kind = 'lem' or size_mark is null)
    and (kind <> 'roll' or size_thickness is not null)
  ),
  add constraint products_size_unit check (kind not in ('lem', 'roll') or unit = 'kg');

-- Рулон ушёл на печать, а не на клеевую машину.
alter table app.day_entries
  drop constraint day_entries_out_reason_check,
  add constraint day_entries_out_reason_check check (out_reason in ('longsong', 'remelt', 'defect', 'sablon', 'other'));
