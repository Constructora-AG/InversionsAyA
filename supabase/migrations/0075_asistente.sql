-- AYA Inversiones · 0075 · Asistente IA (chat con acceso de solo lectura a los datos)
-- Requiere 0071 (pagadurias.dias_gracia_mora) y 0072 (pagos.extraordinario, solicitudes_extraordinarias).
-- Lo usa solo el superadmin (lo controla la aplicación).
--
--  - El esquema `asistente` tiene vistas preparadas con nombres de negocio: créditos, pagos, clientes,
--    solicitudes, pagadurías, líneas, plan de pagos y extraordinarias pactadas. No hay vistas de
--    usuarios, roles, bitácora, API keys ni configuración.
--  - asistente.consulta(q) ejecuta la consulta del modelo en una transacción de SOLO LECTURA, con
--    tiempo límite y máximo 300 filas, con search_path = asistente (los nombres sin esquema solo
--    encuentran estas vistas) y rechaza cualquier referencia a otro esquema (public., auth., …).
--    (Sin rol propio: el usuario del SQL Editor de este Supabase no puede asignarse roles.)

create schema if not exists asistente;
revoke all on schema asistente from public;

-- ── Vistas del asistente ──

create or replace view asistente.creditos as
select
  c.consecutivo as credito, c.solicitud, c.estado as estado_codigo,
  case c.estado when 0 then 'Pendiente' when 1 then 'Documentos recibidos' when 2 then 'Desembolsado'
                when 3 then 'Cobro cartera' when 4 then 'Cobro jurídico' when 5 then 'Terminado'
                when 6 then 'Anulado' when 7 then 'Saldado' end as estado,
  c.fecha as fecha_creacion, c.fecha_desembolso,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente,
  pg.nombre as pagaduria, l.nombre as linea, l.corretaje_anual = 1 as corretaje_anual,
  case when s.periodicidad = 0 then 'Quincenal' else 'Mensual' end as periodicidad,
  s.monto_solicitado as monto_desembolsado, s.valor_corretaje, s.valor_fianza, s.valor_pagare, s.valor_cuota,
  s.interes as tasa_ea,
  greatest(s.tiempo_meses - ab.n, 0) as plazo_cuotas,
  up.saldo, up.fecha as fecha_ultimo_pago,
  greatest(coalesce(up.periodo, 0) - ab.n, 0) as cuotas_pagadas,
  ab.n as abonos_extraordinarios,
  greatest(s.tiempo_meses - coalesce(up.periodo, 0), 0) as cuotas_restantes,
  -- Saldo separado en capital, corretaje y fianza por cobrar (en línea recta por cuotas, como el resumen).
  round(least(coalesce(up.saldo, 0)::numeric, case when tc.total - ab.n > 0
        then coalesce(s.valor_corretaje, 0)::numeric / (tc.total - ab.n) * greatest(s.tiempo_meses - coalesce(up.periodo, 0), 0) else 0 end), 2) as corretaje_por_cobrar,
  round(case when tc.total - ab.n > 0
        then coalesce(s.valor_fianza, 0)::numeric / (tc.total - ab.n) * greatest(s.tiempo_meses - coalesce(up.periodo, 0), 0) else 0 end, 2) as fianza_por_cobrar,
  m.hoy - up.fecha as dias_sin_pago,
  m.plazo as plazo_mora_dias,
  (c.estado in (2, 3, 4) and coalesce(up.saldo, 0) > 0 and up.fecha is not null and m.hoy - up.fecha > m.plazo) as en_mora,
  greatest(m.hoy - up.fecha - m.plazo, 0) as dias_mora,
  -- Residuo: activo, saldo de $40.000 o menos y todas las cuotas del plan pagadas.
  (c.estado in (2, 3, 4) and coalesce(up.saldo, 0) > 0 and up.saldo <= 40000 and coalesce(up.periodo, 0) >= s.tiempo_meses) as es_residuo
from public.creditos c
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
join public.lineas_creditos l on l.id = s.linea_credito
left join lateral (
  select p.saldo, p.fecha, p.periodo from public.pagos p where p.credito = c.consecutivo order by p.periodo desc limit 1
) up on true
cross join lateral (select count(*)::int as n from public.pagos p where p.credito = c.consecutivo and p.extraordinario) ab
cross join lateral (select count(*)::int as total from public.tablas_amortizacion ta where ta.solicitud = c.solicitud and ta.periodo > 0) tc
cross join lateral (
  select (now() at time zone 'America/Bogota')::date as hoy,
         coalesce(pg.dias_gracia_mora, case when s.periodicidad = 0 then 15 else 31 end) as plazo
) m;

create or replace view asistente.pagos as
select
  p.id as pago, p.credito, p.fecha,
  case when p.periodo = 0 then 'desembolso' when p.extraordinario then 'abono extraordinario' else 'cuota' end as tipo,
  case when p.periodo = 0 or p.extraordinario then null
       else p.periodo - (select count(*)::int from public.pagos a where a.credito = p.credito and a.extraordinario and a.periodo < p.periodo) end as numero_cuota,
  p.amortizacion_cuota as valor, p.intereses, p.capital, p.seguro, p.saldo, p.interes as tasa_periodo,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, pg.nombre as pagaduria
from public.pagos p
join public.creditos c on c.consecutivo = p.credito
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria;

create or replace view asistente.clientes as
select
  cl.tipo as tipo_documento, cl.id as documento, t.nombre, t.telefono, t.email, t.direccion,
  pg.nombre as pagaduria, cl.cargo, cl.ingreso_promedio, cl.fecha_ingreso,
  cl.retirado = 1 as retirado, cl.moroso = 1 as moroso, cl.con_credito = 1 as con_credito
from public.clientes cl
join public.terceros t on t.tipo = cl.tipo and t.id = cl.id
join public.pagadurias pg on pg.tipo = cl.tipo_pagaduria and pg.id = cl.id_pagaduria;

create or replace view asistente.solicitudes as
select
  s.consecutivo as solicitud, s.estado as estado_codigo,
  case s.estado when 0 then 'Pendiente' when 1 then 'Aprobada' when 2 then 'Rechazada'
                when 3 then 'En proceso' when 4 then 'Anulada' end as estado,
  s.fecha_solicitud, s.fecha_revision, s.tipo_cliente, s.id_cliente, t.nombre as cliente,
  pg.nombre as pagaduria, l.nombre as linea,
  case when s.periodicidad = 0 then 'Quincenal' else 'Mensual' end as periodicidad,
  s.monto_solicitado, s.tiempo_meses as plazo_cuotas, s.interes as tasa_ea, s.valor_cuota, s.valor_pagare,
  s.valor_corretaje, s.valor_fianza, s.primera_cuota, c.consecutivo as credito
from public.solicitudes s
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
join public.lineas_creditos l on l.id = s.linea_credito
left join public.creditos c on c.solicitud = s.consecutivo;

create or replace view asistente.pagadurias as
select pg.tipo, pg.id, pg.nombre, pg.ciudad, pg.telefono, pg.email, pg.activo = 1 as activa,
       pg.dias_gracia_mora as plazo_mora_propio_dias
from public.pagadurias pg;

create or replace view asistente.lineas_credito as
select l.id, l.nombre, l.interes as tasa_ea, l.corretaje as corretaje_pct, l.corretaje_anual = 1 as corretaje_anual,
       l.fianza as fianza_pct, l.seguro, l.cobro_seguro,
       case when l.periodicidad = 0 then 'Quincenal' else 'Mensual' end as periodicidad,
       l.plazo_minimo, l.plazo_maximo, l.minimo_prestamo, l.maximo_prestamo, l.directo = 1 as pago_directo
from public.lineas_creditos l;

create or replace view asistente.plan_pagos as
select ta.solicitud, ta.credito, ta.periodo, ta.amortizacion_cuota as cuota, ta.intereses, ta.capital,
       ta.seguro, ta.saldo
from public.tablas_amortizacion ta;

create or replace view asistente.extraordinarias_pactadas as
select x.solicitud, c.consecutivo as credito, x.fecha, x.valor
from public.solicitudes_extraordinarias x
left join public.creditos c on c.solicitud = x.solicitud;

-- ── Ejecutor de consultas (solo lectura, solo el esquema asistente) ──
create or replace function asistente.consulta(q text) returns jsonb
language plpgsql security definer set search_path = asistente, pg_temp as $$
declare r jsonb; s text;
begin
  s := btrim(q);
  if s !~* '^(select|with)\s' then raise exception 'Solo se permiten consultas SELECT'; end if;
  if s ~ ';' or s ~* '\m(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|copy|call|do|lock|vacuum|pg_sleep|set_config|dblink|lo_\w+)\M' then
    raise exception 'Consulta no permitida (solo lectura)';
  end if;
  if s ~* '\m(pg_[a-z_]+|information_schema)\M' then
    raise exception 'No se permite consultar el catálogo del sistema';
  end if;
  -- Solo las vistas del esquema asistente: se rechaza cualquier nombre calificado con otro esquema.
  if s ~* '"?\m(public|auth|storage|extensions|vault|graphql|graphql_public|realtime|net|cron|pgsodium|pgbouncer|supabase_[a-z_]+|_realtime|_analytics)\M"?\s*\.' then
    raise exception 'Solo se pueden consultar las vistas del asistente (sin prefijo de esquema)';
  end if;
  perform set_config('transaction_read_only', 'on', true);
  perform set_config('statement_timeout', '20000', true);
  execute 'select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (' || s || ') z limit 300) t' into r;
  return r;
end $$;

revoke all on function asistente.consulta(text) from public, anon, authenticated;
grant usage on schema asistente to service_role;
grant execute on function asistente.consulta(text) to service_role;

-- Entrada en public para PostgREST (que solo expone public): delega en el ejecutor.
create or replace function public.asistente_consulta(q text) returns jsonb
language sql security invoker set search_path = public as $$ select asistente.consulta(q) $$;
revoke all on function public.asistente_consulta(text) from public, anon, authenticated;
grant execute on function public.asistente_consulta(text) to service_role;

-- ── Conversaciones ──
create table if not exists public.asistente_conversaciones (
  id uuid primary key default gen_random_uuid(),
  usuario text not null,
  titulo text not null default '',
  mensajes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists asistente_conversaciones_usuario_idx on public.asistente_conversaciones (usuario, updated_at desc);
alter table public.asistente_conversaciones enable row level security;
revoke all on public.asistente_conversaciones from anon, authenticated, public;
grant select, insert, update, delete on public.asistente_conversaciones to service_role;

notify pgrst, 'reload schema';
