-- Роли две: работник и администратор (FND-6). Менеджер получает права администратора, запись попадает в журнал.
with changed as (
  update app.members set role = 'admin', version = version + 1, updated_at = now()
  where role = 'manager'
  returning id, full_name, status
)
insert into app.audit_log (actor_kind, action, entity, entity_id, before, after)
select 'system', 'member.updated', 'member', id,
  jsonb_build_object('full_name', full_name, 'role', 'manager', 'status', status),
  jsonb_build_object('full_name', full_name, 'role', 'admin', 'status', status)
from changed;

alter table app.members drop constraint members_role_check;
alter table app.members add constraint members_role_check check (role in ('worker', 'admin'));
