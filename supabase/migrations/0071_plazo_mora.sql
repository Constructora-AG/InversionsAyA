-- AYA Inversiones · 0071 · Plazo de mora: 15 días quincenal, 31 mensual, configurable por pagaduría
-- Antes: en mora con más de 15 días (quincenal) o 30 días (mensual) desde el último pago.
-- Ahora: en mora con MÁS de N días desde el último pago, donde N es el plazo propio de la
-- pagaduría del crédito (pagadurias.dias_gracia_mora) o, si no tiene, el general según la
-- periodicidad: 15 días quincenal, 31 días mensual (dias_gracia_mora(periodicidad)).
-- El plazo de la pagaduría manda sobre la periodicidad. ENSIS SECURITY queda con 60 días.
-- Los días de mora se cuentan desde que vence el plazo (mensual: el día 32 sin pago = 1 día de mora).
-- En TypeScript la regla vive en src/lib/creditos/mora.ts.
-- Nota: el "15 else 30" que queda en otras funciones (proyecciones, próximos a vencer) es la
-- duración de la cuota, no el plazo de mora, y no cambia.

create or replace function public.dias_gracia_mora(p_periodicidad int) returns int
language sql immutable parallel safe as $$ select case when p_periodicidad = 0 then 15 else 31 end $$;

alter table public.pagadurias add column if not exists dias_gracia_mora int
  check (dias_gracia_mora is null or dias_gracia_mora between 1 and 365);
comment on column public.pagadurias.dias_gracia_mora is
  'Días sin pago antes de que un crédito de esta pagaduría entre en mora. Vacío = plazo general por periodicidad (dias_gracia_mora(periodicidad): 15 quincenal, 31 mensual).';

do $$ declare n int; begin
  update public.pagadurias set dias_gracia_mora = 60 where upper(nombre) like '%ENSIS%';
  get diagnostics n = row_count;
  if n = 0 then raise warning 'No se encontró la pagaduría ENSIS SECURITY: asigne su plazo de mora (60 días) desde el panel.';
  else raise notice 'Plazo de mora de 60 días asignado a % pagaduría(s) ENSIS.', n; end if;
end $$;

-- ── Vista de créditos: misma definición de 0002 + columna dias_mora al final ──
create or replace view public.v_creditos as
select
  c.consecutivo, c.solicitud, c.estado, c.fecha, c.fecha_desembolso, c.ultima_cuota,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente,
  s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria,
  s.linea_credito, l.nombre as linea,
  s.monto_solicitado, s.valor_pagare, s.valor_cuota, s.tiempo_meses, s.periodicidad, s.directo,
  s.interes, s.cobro_seguro, s.seguro,
  up.saldo, up.fecha as fecha_ultimo_pago, up.periodo as periodo_ultimo_pago,
  cl.moroso,
  ((now() at time zone 'America/Bogota')::date - up.fecha) as dias_sin_pago,
  (c.estado in (2, 3, 4) and coalesce(up.saldo, 0) > 0 and up.fecha is not null
   and ((now() at time zone 'America/Bogota')::date - up.fecha) > coalesce(pg.dias_gracia_mora, public.dias_gracia_mora(s.periodicidad))) as en_mora,
  greatest(((now() at time zone 'America/Bogota')::date - up.fecha) - coalesce(pg.dias_gracia_mora, public.dias_gracia_mora(s.periodicidad)), 0) as dias_mora,
  coalesce(pg.dias_gracia_mora, public.dias_gracia_mora(s.periodicidad)) as dias_gracia_mora
from public.creditos c
join public.solicitudes s on s.consecutivo = c.solicitud
join public.clientes cl on cl.tipo = s.tipo_cliente and cl.id = s.id_cliente
join public.terceros t on t.tipo = cl.tipo and t.id = cl.id
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
join public.lineas_creditos l on l.id = s.linea_credito
left join lateral (
  select p.saldo, p.fecha, p.periodo from public.pagos p
  where p.credito = c.consecutivo order by p.periodo desc limit 1
) up on true;

revoke all on public.v_creditos from anon, authenticated, public;
grant select on public.v_creditos to service_role;

-- ── Bandera clientes.moroso (también pasa a la fecha de Bogotá, como la vista) ──
create or replace function public.actualizar_moroso(p_tipo text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_mora boolean;
begin
  select coalesce(bool_or(
           up.saldo > 0 and up.fecha is not null
           and ((now() at time zone 'America/Bogota')::date - up.fecha) > coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad))
         ), false)
    into v_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  left join lateral (select p.saldo, p.fecha from pagos p where p.credito = c.consecutivo order by p.periodo desc limit 1) up on true
  where s.tipo_cliente = p_tipo and s.id_cliente = p_id and c.estado in (2, 3, 4);

  update clientes set moroso = case when v_mora then 1 else 0 end where tipo = p_tipo and id = p_id;
end $$;

-- ── API v2: indicadores ──
create or replace function public.api_v2_kpis() returns jsonb
language sql stable security definer set search_path = public as $$
with activa as (
  select count(*) as cantidad, coalesce(sum(s.monto_solicitado), 0) as monto_total
  from creditos c join solicitudes s on s.consecutivo = c.solicitud where c.estado in (2,3,4)
), saldo as (
  select coalesce(sum(u.saldo), 0) as saldo_total
  from _api_ultimo_pago u join creditos c on c.consecutivo = u.credito where c.estado in (2,3,4)
), cl as (
  select count(*) as total, coalesce(sum(moroso), 0) as morosos, coalesce(sum(con_credito), 0) as con_credito
  from clientes where retirado = 0
), ing as (
  select coalesce(sum(intereses), 0) as intereses, coalesce(sum(seguro), 0) as seguros from pagos
), mora as (
  select count(*) as en_mora, coalesce(sum(u.saldo), 0) as saldo_mora
  from creditos c join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  join _api_ultimo_pago u on u.credito = c.consecutivo
  where c.estado in (2,3,4) and u.saldo > 0
    and (_api_hoy() - u.fecha) > coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad))
)
select jsonb_build_object(
  'cartera_activa', jsonb_build_object(
     'creditos', a.cantidad, 'monto_desembolsado', round(a.monto_total, 2), 'saldo_pendiente', round(sa.saldo_total, 2)),
  'creditos_terminados', (select count(*) from creditos where estado = 5),
  'solicitudes_pendientes', (select count(*) from solicitudes where estado = 0),
  'clientes', jsonb_build_object('activos', cl.total, 'morosos', cl.morosos, 'con_credito', cl.con_credito),
  'ingresos', jsonb_build_object('intereses_cobrados', round(i.intereses, 2), 'seguros_cobrados', round(i.seguros, 2),
                                 'total', round(i.intereses + i.seguros, 2)),
  'mora', jsonb_build_object(
     'creditos_en_mora', m.en_mora, 'saldo_en_mora', round(m.saldo_mora, 2),
     'tasa_mora', case when a.cantidad > 0 then round(m.en_mora::numeric / a.cantidad * 100, 2) else 0 end,
     'porcentaje_saldo_mora', case when sa.saldo_total > 0 then round(m.saldo_mora / sa.saldo_total * 100, 2) else 0 end)
)
from activa a, saldo sa, cl, ing i, mora m
$$;

create or replace function public.api_v2_cartera_rangos() returns jsonb
language sql stable security definer set search_path = public as $$
with d as (
  select greatest((_api_hoy() - u.fecha) - coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad)), 0) as dias, u.saldo
  from creditos c join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  join _api_ultimo_pago u on u.credito = c.consecutivo
  where c.estado in (2,3,4) and u.saldo > 0
), r(orden, clave, label, lo, hi) as (values
  (1, 'al_dia', 'Al día (0 días)', -1, 0), (2, '1_30', '1 - 30 días', 1, 30), (3, '31_60', '31 - 60 días', 31, 60),
  (4, '61_90', '61 - 90 días', 61, 90), (5, 'mas_90', 'Más de 90 días', 91, 2147483647))
select jsonb_agg(jsonb_build_object('label', r.label,
                                    'cantidad', (select count(*) from d where d.dias between greatest(r.lo, 0) and r.hi),
                                    'saldo', round(coalesce((select sum(saldo) from d where d.dias between greatest(r.lo, 0) and r.hi), 0), 2))
                 order by r.orden)
from r
$$;

create or replace function public.api_v2_mora(p_orden text default 'saldo') returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by
           case when p_orden = 'dias' then x.dias_mora else 0 end desc,
           x.saldo_actual desc,
           x.dias_mora desc), '[]'::jsonb)
  from (
    select c.consecutivo, t.nombre as cliente, t.tipo as tipo_cliente, t.id as id_cliente,
           pa.nombre as pagaduria, lc.nombre as linea,
           s.monto_solicitado::float8 as monto_solicitado, s.tiempo_meses, s.interes::float8 as interes, s.periodicidad,
           u.saldo::float8 as saldo_actual, u.fecha as fecha_ultimo_pago,
           greatest((_api_hoy() - u.fecha) - coalesce(pa.dias_gracia_mora, dias_gracia_mora(s.periodicidad)), 0) as dias_mora,
           c.estado,
           case c.estado when 2 then 'Desembolsado' when 3 then 'Cobro Cartera' when 4 then 'Cobro Jurídico' end as estado_texto
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    join pagadurias pa on pa.tipo = s.tipo_pagaduria and pa.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    join _api_ultimo_pago u on u.credito = c.consecutivo
    where c.estado in (2,3,4) and u.saldo > 0
      and (_api_hoy() - u.fecha) > coalesce(pa.dias_gracia_mora, dias_gracia_mora(s.periodicidad))
  ) x
$$;

-- Clasificación A-E al vuelo.
create or replace function public.api_v2_clasificacion() returns jsonb
language sql stable security definer set search_path = public as $$
with d as (
  select c.consecutivo, t.nombre as cliente, t.tipo as tipo_cliente, t.id as id_cliente, u.saldo::float8 as saldo,
         greatest((_api_hoy() - u.fecha) - coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad)), 0) as dias_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
  join _api_ultimo_pago u on u.credito = c.consecutivo
  where c.estado in (2,3,4) and u.saldo > 0
), cat as (
  select d.*,
    case when dias_mora <= 30 then 'A' when dias_mora <= 60 then 'B' when dias_mora <= 90 then 'C'
         when dias_mora <= 180 then 'D' else 'E' end as categoria
  from d
), prov as (
  select cat.*, round((saldo::numeric * case categoria when 'A' then 0.01 when 'B' then 0.032 when 'C' then 0.20
                                              when 'D' then 0.50 else 1.00 end), 2) as provision
  from cat
), letras(l) as (values ('A'), ('B'), ('C'), ('D'), ('E'))
select jsonb_build_object(
  'fecha_corte', _api_hoy(),
  'calculado_al_vuelo', true,
  'resumen', (select jsonb_object_agg(l, (select count(*) from prov where categoria = l)) from letras),
  'provisiones', (select jsonb_object_agg(l, coalesce((select sum(provision) from prov where categoria = l), 0)) from letras),
  'detalle', coalesce((select jsonb_agg(jsonb_build_object(
      'consecutivo', consecutivo, 'cliente', cliente, 'tipo_cliente', tipo_cliente, 'id_cliente', id_cliente,
      'saldo', saldo, 'dias_mora', dias_mora, 'categoria', categoria, 'provision', provision, 'fecha_corte', _api_hoy())
      order by dias_mora desc) from prov), '[]'::jsonb))
$$;

-- ── Informes: créditos activos con el plazo de mora de su pagaduría ──
create or replace function public.inf_creditos_activos()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]')
  from (
    select c.consecutivo, c.estado, s.periodicidad, s.monto_solicitado, s.tiempo_meses, s.interes,
           s.seguro, s.cobro_seguro, s.valor_cuota, s.valor_corretaje, c.fecha_desembolso,
           t.tipo as tipo_cliente, t.id as id_cliente, t.nombre as nombre_cliente,
           pg.tipo as tipo_pagaduria, pg.id as id_pagaduria, pg.nombre as nombre_pagaduria,
           coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad)) as dias_gracia_mora,
           lc.nombre as nombre_linea,
           coalesce(tc.total_cuotas, 0) as total_cuotas,
           up.saldo as saldo_actual, up.fecha as fecha_ultimo_pago, up.periodo as ultimo_periodo
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    left join (select ta.solicitud, count(*) as total_cuotas from tablas_amortizacion ta where ta.periodo > 0 group by ta.solicitud) tc
           on tc.solicitud = s.consecutivo
    left join lateral (
      select p.saldo, p.fecha, p.periodo from pagos p where p.credito = c.consecutivo order by p.periodo desc limit 1
    ) up on true
    where c.estado in (2, 3, 4)
  ) x
$$;

-- ── Pagadurías: la vista y el guardado incluyen el plazo de mora ──
create or replace view public.v_pagadurias as
select p.tipo, p.id, p.nombre, p.direccion, p.telefono, p.email, p.ciudad, p.activo,
       count(c.id) filter (where c.retirado = 0) as clientes,
       count(c.id) filter (where c.retirado = 0 and c.moroso = 1) as morosos,
       count(c.id) filter (where c.retirado = 0 and c.con_credito = 1) as con_credito,
       (select count(*) from pagadurias_lineas_credito pl where pl.tipo_pagaduria = p.tipo and pl.id_pagaduria = p.id) as lineas,
       p.dias_gracia_mora
from public.pagadurias p
left join public.clientes c on c.tipo_pagaduria = p.tipo and c.id_pagaduria = p.id
group by p.tipo, p.id;

revoke all on public.v_pagadurias from anon, authenticated, public;
grant select on public.v_pagadurias to service_role;

drop function if exists public.guardar_pagaduria(boolean,text,text,text,text,text,text,text,int,int[],text);
create or replace function public.guardar_pagaduria(
  p_nuevo boolean, p_tipo text, p_id text, p_nombre text, p_direccion text, p_telefono text, p_email text,
  p_ciudad text, p_activo int, p_lineas int[], p_usuario text, p_dias_gracia_mora int default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_id), '') = '' then raise exception 'La identificación es obligatoria'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  if coalesce(trim(p_email), '') <> '' and trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo electrónico no es válido';
  end if;
  if p_dias_gracia_mora is not null and p_dias_gracia_mora not between 1 and 365 then
    raise exception 'El plazo de mora debe estar entre 1 y 365 días';
  end if;

  if p_nuevo then
    if exists (select 1 from pagadurias where tipo = p_tipo and id = p_id) then
      raise exception 'La pagaduría con esta identificación ya ha sido registrada anteriormente';
    end if;
    insert into pagadurias (tipo, id, nombre, direccion, telefono, email, ciudad, activo, dias_gracia_mora)
    values (p_tipo, p_id, trim(p_nombre), coalesce(p_direccion, ''), coalesce(p_telefono, ''), coalesce(trim(p_email), ''), coalesce(p_ciudad, ''), coalesce(p_activo, 1), p_dias_gracia_mora);
  else
    update pagadurias set activo = coalesce(p_activo, 1), nombre = trim(p_nombre), direccion = coalesce(p_direccion, ''),
      telefono = coalesce(p_telefono, ''), email = coalesce(trim(p_email), ''), ciudad = coalesce(p_ciudad, ''),
      dias_gracia_mora = p_dias_gracia_mora
    where tipo = p_tipo and id = p_id;
    if not found then raise exception 'La pagaduría no existe'; end if;
    delete from pagadurias_lineas_credito where tipo_pagaduria = p_tipo and id_pagaduria = p_id;
  end if;

  insert into pagadurias_lineas_credito (tipo_pagaduria, id_pagaduria, linea_credito)
  select p_tipo, p_id, l.id from lineas_creditos l where l.id = any(coalesce(p_lineas, '{}'::int[]));

  perform _log(p_usuario, 'Pagadurias', case when p_nuevo then 'Insertar' else 'Modificar' end || ' pagaduría: ' || p_id, p_id);
end $$;

revoke all on function public.guardar_pagaduria(boolean,text,text,text,text,text,text,text,int,int[],text,int) from public, anon, authenticated;
grant execute on function public.guardar_pagaduria(boolean,text,text,text,text,text,text,text,int,int[],text,int) to service_role;

-- Recalcula de una vez la bandera de todos los clientes con la regla nueva (lo mismo que hace el cron diario).
select public.actualizar_todos_los_morosos();

notify pgrst, 'reload schema';
