-- Permisos del esquema public: solo service_role (el servidor de la aplicación) tiene acceso.
-- Ejecutar SIEMPRE después de restaurar un respaldo. Se puede repetir sin daño.
--
-- Postgres permite a todos ejecutar una función recién creada, y restaurar las crea de nuevo. Los
-- respaldos hechos con la versión anterior de respaldo.sh no guardan permisos, así que sin este paso las funciones que
-- corren con permisos elevados quedarían disponibles para la llave pública.
-- Al final muestra lo que haya quedado abierto: debe salir vacío.

begin;

do $$ declare r record; begin
  for r in select c.oid::regclass as objeto, c.relkind from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S') loop
    execute format('revoke all on %s %s from public, anon, authenticated', case when r.relkind = 'S' then 'sequence' else 'table' end, r.objeto);
    execute format('grant all on %s %s to service_role', case when r.relkind = 'S' then 'sequence' else 'table' end, r.objeto);
    if r.relkind in ('r', 'p') then execute format('alter table %s enable row level security', r.objeto); end if;
  end loop;

  -- Las funciones de extensiones (deptype e) conservan sus permisos.
  for r in select p.oid::regprocedure as funcion from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e') loop
    execute format('revoke all on routine %s from public, anon, authenticated', r.funcion);
    execute format('grant execute on routine %s to service_role', r.funcion);
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';

select rol, 'función' as tipo, p.oid::regprocedure::text as abierto
from pg_proc p cross join unnest(array['anon', 'authenticated']) rol
where p.pronamespace = 'public'::regnamespace and has_function_privilege(rol, p.oid, 'execute')
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
union all
select rol, 'tabla o vista', c.oid::regclass::text
from pg_class c cross join unnest(array['anon', 'authenticated']) rol
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
  and (has_table_privilege(rol, c.oid, 'select') or has_table_privilege(rol, c.oid, 'insert, update, delete'));
