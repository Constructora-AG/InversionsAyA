-- AYA Inversiones · 0000 · Endurecimiento posterior a la carga desde MySQL.
-- Se ejecuta después de pgloader (instalación nueva) y es idempotente.
-- 1) RLS en todas las tablas de public sin políticas: anon/authenticated no leen nada.
-- 2) Solo service_role (el servidor de la app) tiene acceso.
-- 3) Consecutivos de solicitudes y créditos con secuencias (antes MAX()+1).

do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

create sequence if not exists public.solicitudes_consecutivo_seq owned by public.solicitudes.consecutivo;
select setval('public.solicitudes_consecutivo_seq', greatest(1, (select coalesce(max(consecutivo), 0) from public.solicitudes)));
alter table public.solicitudes alter column consecutivo set default nextval('public.solicitudes_consecutivo_seq');

create sequence if not exists public.creditos_consecutivo_seq owned by public.creditos.consecutivo;
select setval('public.creditos_consecutivo_seq', greatest(1, (select coalesce(max(consecutivo), 0) from public.creditos)));
alter table public.creditos alter column consecutivo set default nextval('public.creditos_consecutivo_seq');

notify pgrst, 'reload schema';
