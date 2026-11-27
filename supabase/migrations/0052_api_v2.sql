-- AYA Inversiones · 0052 · API REST v2 (solo lectura), réplica de administrador/api/v2/index.php
-- Cada recurso es una función STABLE: Postgres rechaza cualquier escritura dentro de ella
-- (equivale al SET SESSION TRANSACTION READ ONLY del original).
-- La única función que escribe es api_v2_autenticar (contador de peticiones y último uso).
-- "Hoy" = fecha de Bogotá.

begin;

-- ── Utilidades ──────────────────────────────────────────────────────────────
create or replace function public._api_hoy() returns date language sql stable as $$
  select (now() at time zone 'America/Bogota')::date
$$;

-- Último pago por crédito (mayor id, como el original: MAX(id) GROUP BY credito).
create or replace view public._api_ultimo_pago as
select p.credito, p.saldo, p.fecha, p.periodo
from public.pagos p
join (select credito, max(id) as id from public.pagos group by credito) m on m.id = p.id;
revoke all on public._api_ultimo_pago from anon, authenticated, public;

create or replace function public._api_meta(p_total bigint, p_pagina int, p_limite int) returns jsonb
language sql immutable as $$
  select jsonb_build_object('total', p_total, 'pagina', p_pagina, 'limite', p_limite,
                            'paginas', ceil(p_total::numeric / greatest(1, p_limite))::int)
$$;

create or replace function public._api_estado_credito(e int) returns text language sql immutable as $$
  select case e when 0 then 'Pendiente' when 1 then 'Documentos Recibidos' when 2 then 'Desembolsado'
    when 3 then 'Cobro Cartera' when 4 then 'Cobro Jurídico' when 5 then 'Terminado' when 6 then 'Anulado'
    else 'Desconocido' end
$$;

create or replace function public._api_estado_solicitud(e int) returns text language sql immutable as $$
  select case e when 0 then 'Pendiente' when 1 then 'Aprobada' when 2 then 'Rechazada'
    when 3 then 'En Proceso' when 4 then 'Anulada' else 'Desconocido' end
$$;

-- ── Autenticación + límite de peticiones (única escritura) ──────────────────
-- Devuelve null si la llave no existe; si existe: {id, activo, scopes, usadas, ventana}.
create or replace function public.api_v2_autenticar(p_hash text, p_limite int default 120)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare k record; v_ventana int := floor(extract(epoch from now()) / 60)::int; v_usadas int;
begin
  select id, activo, coalesce(nullif(trim(scopes), ''), '*') as scopes into k
  from api_keys where api_key_hash = p_hash limit 1;
  if not found then return null; end if;
  if not k.activo then
    return jsonb_build_object('id', k.id, 'activo', false, 'scopes', k.scopes);
  end if;

  insert into api_rate_limit (key_id, ventana, contador) values (k.id, v_ventana, 1)
  on conflict (key_id) do update
    set contador = case when api_rate_limit.ventana = v_ventana then api_rate_limit.contador + 1 else 1 end,
        ventana = v_ventana
  returning contador into v_usadas;

  if v_usadas <= p_limite then
    update api_keys set ultimo_uso = now() at time zone 'utc' where id = k.id;
  end if;

  return jsonb_build_object('id', k.id, 'activo', true, 'scopes', k.scopes, 'usadas', v_usadas, 'ventana', v_ventana);
end $$;

-- ── Indicadores ─────────────────────────────────────────────────────────────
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
  join _api_ultimo_pago u on u.credito = c.consecutivo
  where c.estado in (2,3,4) and u.saldo > 0
    and (_api_hoy() - u.fecha) > case when s.periodicidad = 0 then 15 else 30 end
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

create or replace function public.api_v2_cartera() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('estado', estado, 'estado_label', _api_estado_credito(estado),
                                               'cantidad', cantidad, 'monto', monto) order by estado), '[]'::jsonb)
  from (select c.estado, count(*) as cantidad, coalesce(sum(s.monto_solicitado), 0) as monto
        from creditos c join solicitudes s on s.consecutivo = c.solicitud group by c.estado) x
$$;

create or replace function public.api_v2_cartera_rangos() returns jsonb
language sql stable security definer set search_path = public as $$
with d as (
  select greatest((_api_hoy() - u.fecha) - case when s.periodicidad = 0 then 15 else 30 end, 0) as dias, u.saldo
  from creditos c join solicitudes s on s.consecutivo = c.solicitud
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
           greatest((_api_hoy() - u.fecha) - case when s.periodicidad = 0 then 15 else 30 end, 0) as dias_mora,
           c.estado,
           case c.estado when 2 then 'Desembolsado' when 3 then 'Cobro Cartera' when 4 then 'Cobro Jurídico' end as estado_texto
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    join pagadurias pa on pa.tipo = s.tipo_pagaduria and pa.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    join _api_ultimo_pago u on u.credito = c.consecutivo
    where c.estado in (2,3,4) and u.saldo > 0
      and (_api_hoy() - u.fecha) > case when s.periodicidad = 0 then 15 else 30 end
  ) x
$$;

create or replace function public.api_v2_proyeccion(p_meses int default 6) returns jsonb
language sql stable security definer set search_path = public as $$
with meses as (
  select to_char(date_trunc('month', _api_hoy()) + make_interval(months => i), 'YYYY-MM') as ym, i
  from generate_series(0, greatest(1, least(24, p_meses)) - 1) i
), lp as (
  select p.credito, p.periodo as max_periodo, p.fecha as fecha_ultimo
  from pagos p join (select credito, max(periodo) as mp from pagos group by credito) m
    on m.credito = p.credito and m.mp = p.periodo
), cuotas as (
  select to_char(lp.fecha_ultimo + ((ta.periodo - lp.max_periodo) * case when s.periodicidad = 0 then 15 else 30 end), 'YYYY-MM') as ym,
         ta.credito, ta.amortizacion_cuota as cuota
  from tablas_amortizacion ta
  join creditos c on c.consecutivo = ta.credito
  join solicitudes s on s.consecutivo = c.solicitud
  join lp on lp.credito = ta.credito
  where c.estado in (2,3,4) and ta.periodo > lp.max_periodo and ta.amortizacion_cuota > 0 and lp.fecha_ultimo is not null
)
select jsonb_agg(jsonb_build_object(
  'mes', m.ym,
  'creditos', (select count(distinct credito) from cuotas where cuotas.ym = m.ym),
  'cuotas', (select count(*) from cuotas where cuotas.ym = m.ym),
  'recaudo_proyectado', round(coalesce((select sum(cuota) from cuotas where cuotas.ym = m.ym), 0), 2)) order by m.i)
from meses m
$$;

create or replace function public.api_v2_rentabilidad() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'linea', linea, 'creditos', creditos, 'monto_total', monto_total::float8,
    'intereses_cobrados', intereses::float8, 'seguros_cobrados', seguros::float8,
    'ingresos_totales', round(intereses + seguros, 2),
    'tasa_retorno', case when monto_total > 0 then round((intereses + seguros) / monto_total * 100, 2) else 0 end
  ) order by monto_total desc), '[]'::jsonb)
  from (
    select lc.nombre as linea, count(distinct c.consecutivo) as creditos,
           coalesce(sum(s.monto_solicitado), 0)::numeric as monto_total,
           coalesce(sum(p.intereses), 0)::numeric as intereses, coalesce(sum(p.seguro), 0)::numeric as seguros
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join lineas_creditos lc on lc.id = s.linea_credito
    left join pagos p on p.credito = c.consecutivo
    where c.estado not in (0, 6)
    group by lc.id, lc.nombre
  ) x
$$;

create or replace function public.api_v2_recaudo(p_desde date, p_hasta date, p_pagina int, p_limite int)
returns jsonb language sql stable security definer set search_path = public as $$
with base as (
  select p.id, p.fecha, p.credito, p.periodo, p.capital::float8 as capital, p.intereses::float8 as intereses,
         p.seguro::float8 as seguro, p.amortizacion_cuota::float8 as amortizacion_cuota, p.saldo::float8 as saldo,
         t.nombre as cliente, s.tipo_cliente, s.id_cliente
  from pagos p
  join creditos c on c.consecutivo = p.credito
  join solicitudes s on s.consecutivo = c.solicitud
  left join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
  where p.fecha >= p_desde and p.fecha <= p_hasta and coalesce(p.periodo, 0) > 0
), tot as (
  select count(*) as cuotas, count(distinct credito) as creditos, coalesce(sum(capital), 0) as capital,
         coalesce(sum(intereses), 0) as intereses, coalesce(sum(seguro), 0) as seguro,
         coalesce(sum(amortizacion_cuota), 0) as valor_cuotas from base
)
select jsonb_build_object(
  'desde', p_desde, 'hasta', p_hasta,
  'totales', jsonb_build_object('cuotas', t.cuotas, 'creditos', t.creditos, 'capital', round(t.capital::numeric, 2),
                                'intereses', round(t.intereses::numeric, 2), 'seguro', round(t.seguro::numeric, 2),
                                'valor_cuotas', round(t.valor_cuotas::numeric, 2)),
  'items', coalesce((select jsonb_agg(to_jsonb(b) order by b.fecha desc, b.id desc)
                     from (select * from base order by fecha desc, id desc limit p_limite offset (p_pagina - 1) * p_limite) b), '[]'::jsonb),
  'paginacion', _api_meta(t.cuotas, p_pagina, p_limite))
from tot t
$$;

-- Clasificación A-E al vuelo (no existe la tabla clasificacion_cartera; el original caía en este cálculo).
create or replace function public.api_v2_clasificacion() returns jsonb
language sql stable security definer set search_path = public as $$
with d as (
  select c.consecutivo, t.nombre as cliente, t.tipo as tipo_cliente, t.id as id_cliente, u.saldo::float8 as saldo,
         greatest((_api_hoy() - u.fecha) - case when s.periodicidad = 0 then 15 else 30 end, 0) as dias_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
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

-- ── Créditos ────────────────────────────────────────────────────────────────
create or replace function public.api_v2_creditos(p_estado int, p_tipo text, p_id text, p_pagina int, p_limite int)
returns jsonb language sql stable security definer set search_path = public as $$
with base as (
  select c.consecutivo, c.estado, _api_estado_credito(c.estado) as estado_texto, c.fecha, c.fecha_desembolso,
         s.monto_solicitado::float8 as monto_solicitado, s.tiempo_meses, s.interes::float8 as interes, s.periodicidad,
         t.nombre as cliente, t.tipo as tipo_cliente, t.id as id_cliente, pa.nombre as pagaduria, lc.nombre as linea,
         u.saldo::float8 as saldo_actual, u.fecha as fecha_ultimo_pago
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
  join pagadurias pa on pa.tipo = s.tipo_pagaduria and pa.id = s.id_pagaduria
  join lineas_creditos lc on lc.id = s.linea_credito
  left join _api_ultimo_pago u on u.credito = c.consecutivo
  where (p_estado is null or c.estado = p_estado)
    and (p_tipo is null or (s.tipo_cliente = p_tipo and s.id_cliente = p_id))
)
select jsonb_build_object(
  'items', coalesce((select jsonb_agg(to_jsonb(b) order by b.consecutivo desc)
                     from (select * from base order by consecutivo desc limit p_limite offset (p_pagina - 1) * p_limite) b), '[]'::jsonb),
  'paginacion', _api_meta((select count(*) from base), p_pagina, p_limite))
$$;

create or replace function public.api_v2_credito(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
    'monto_solicitado', s.monto_solicitado::float8, 'tiempo_meses', s.tiempo_meses, 'interes', s.interes::float8,
    'periodicidad', s.periodicidad, 'tipo_cliente', s.tipo_cliente, 'id_cliente', s.id_cliente,
    'tipo_pagaduria', s.tipo_pagaduria, 'id_pagaduria', s.id_pagaduria,
    'cliente', t.nombre, 'pagaduria', pa.nombre, 'linea', lc.nombre,
    'fianza', lc.fianza::float8, 'corretaje', lc.corretaje::float8, 'seguro', lc.seguro::float8,
    'saldo_actual', u.saldo::float8, 'fecha_ultimo_pago', u.fecha,
    'total_cuotas_pagadas', (select count(*) from pagos where credito = c.consecutivo))
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
  join pagadurias pa on pa.tipo = s.tipo_pagaduria and pa.id = s.id_pagaduria
  join lineas_creditos lc on lc.id = s.linea_credito
  left join _api_ultimo_pago u on u.credito = c.consecutivo
  where p_id ~ '^\d{1,9}$' and c.consecutivo = p_id::int
  limit 1
$$;

create or replace function public.api_v2_pagos(p_credito text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('credito', p_credito,
    'items', coalesce(jsonb_agg(jsonb_build_object('id', id, 'credito', credito, 'fecha', fecha, 'periodo', periodo,
       'interes', interes::float8, 'intereses', intereses::float8, 'capital', capital::float8, 'seguro', seguro::float8,
       'amortizacion_cuota', amortizacion_cuota::float8, 'saldo', saldo::float8) order by periodo), '[]'::jsonb),
    'total_cuotas', count(id))
  from pagos where p_credito ~ '^\d{1,9}$' and credito = p_credito::int
$$;

create or replace function public.api_v2_amortizacion(p_credito text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record; v_ultimo int; v_filas jsonb; v_total int; v_pagadas int; v_cap numeric; v_val numeric;
begin
  if p_credito !~ '^\d{1,9}$' then return null; end if;
  select consecutivo, solicitud, estado into c from creditos where consecutivo = p_credito::int;
  if not found then return null; end if;
  select coalesce(max(periodo), 0) into v_ultimo from pagos where credito = c.consecutivo;

  with filas as (
    select periodo, interes::float8 as interes, intereses::float8 as intereses, capital::float8 as capital,
           seguro::float8 as seguro, amortizacion_cuota::float8 as amortizacion_cuota, saldo::float8 as saldo
    from tablas_amortizacion where credito = c.consecutivo
    union all
    select periodo, interes::float8, intereses::float8, capital::float8, seguro::float8, amortizacion_cuota::float8, saldo::float8
    from tablas_amortizacion
    where solicitud = c.solicitud and not exists (select 1 from tablas_amortizacion where credito = c.consecutivo)
  )
  select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('pagada', f.periodo <= v_ultimo) order by f.periodo), '[]'::jsonb),
         count(*), count(*) filter (where periodo <= v_ultimo),
         coalesce(sum(capital) filter (where periodo > v_ultimo), 0), coalesce(sum(amortizacion_cuota) filter (where periodo > v_ultimo), 0)
    into v_filas, v_total, v_pagadas, v_cap, v_val
  from filas f;

  return jsonb_build_object('credito', c.consecutivo, 'solicitud', c.solicitud, 'estado', c.estado,
    'estado_texto', _api_estado_credito(c.estado), 'cuotas_totales', v_total, 'cuotas_pagadas', v_pagadas,
    'cuotas_pendientes', v_total - v_pagadas, 'capital_pendiente', round(v_cap, 2), 'valor_pendiente', round(v_val, 2),
    'items', v_filas);
end $$;

-- ── Solicitudes ─────────────────────────────────────────────────────────────
create or replace function public.api_v2_solicitudes(p_estado int, p_tipo text, p_id text, p_pagina int, p_limite int)
returns jsonb language sql stable security definer set search_path = public as $$
with base as (
  select so.consecutivo, so.estado, _api_estado_solicitud(so.estado) as estado_texto, so.fecha_solicitud,
         so.monto_solicitado::float8 as monto_solicitado, so.tiempo_meses, so.interes::float8 as interes, so.periodicidad,
         t.nombre as cliente, t.tipo as tipo_cliente, t.id as id_cliente, pa.nombre as pagaduria, lc.nombre as linea
  from solicitudes so
  join terceros t on t.tipo = so.tipo_cliente and t.id = so.id_cliente
  join pagadurias pa on pa.tipo = so.tipo_pagaduria and pa.id = so.id_pagaduria
  join lineas_creditos lc on lc.id = so.linea_credito
  where (p_estado is null or so.estado = p_estado)
    and (p_tipo is null or (so.tipo_cliente = p_tipo and so.id_cliente = p_id))
)
select jsonb_build_object(
  'items', coalesce((select jsonb_agg(to_jsonb(b) order by b.consecutivo desc)
                     from (select * from base order by consecutivo desc limit p_limite offset (p_pagina - 1) * p_limite) b), '[]'::jsonb),
  'paginacion', _api_meta((select count(*) from base), p_pagina, p_limite))
$$;

create or replace function public.api_v2_solicitud(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(so) || jsonb_build_object(
    'estado_texto', _api_estado_solicitud(so.estado),
    'cliente', t.nombre, 'pagaduria', pa.nombre, 'linea', lc.nombre,
    'credito', c.consecutivo, 'estado_credito', c.estado,
    'estado_credito_texto', case when c.estado is null then null else _api_estado_credito(c.estado) end)
  from solicitudes so
  left join terceros t on t.tipo = so.tipo_cliente and t.id = so.id_cliente
  left join pagadurias pa on pa.tipo = so.tipo_pagaduria and pa.id = so.id_pagaduria
  left join lineas_creditos lc on lc.id = so.linea_credito
  left join creditos c on c.solicitud = so.consecutivo
  where p_id ~ '^\d{1,9}$' and so.consecutivo = p_id::int
  limit 1
$$;

-- ── Clientes ────────────────────────────────────────────────────────────────
create or replace function public.api_v2_clientes(p_morosos int, p_buscar text, p_pagina int, p_limite int)
returns jsonb language sql stable security definer set search_path = public as $$
with base as (
  select t.tipo, t.id, t.nombre, t.email, t.telefono, cl.cargo, cl.ingreso_promedio::float8 as ingreso_promedio,
         cl.moroso = 1 as moroso, cl.con_credito = 1 as con_credito, cl.fecha_ingreso, pa.nombre as pagaduria
  from clientes cl
  join terceros t on t.tipo = cl.tipo and t.id = cl.id
  left join pagadurias pa on pa.tipo = cl.tipo_pagaduria and pa.id = cl.id_pagaduria
  where cl.retirado = 0
    and (p_morosos is null or cl.moroso = p_morosos)
    and (p_buscar is null or t.nombre ilike '%' || replace(replace(replace(p_buscar, '\', '\\'), '%', '\%'), '_', '\_') || '%'
                          or t.id ilike '%' || replace(replace(replace(p_buscar, '\', '\\'), '%', '\%'), '_', '\_') || '%')
)
select jsonb_build_object(
  'items', coalesce((select jsonb_agg(to_jsonb(b) order by b.nombre)
                     from (select * from base order by nombre limit p_limite offset (p_pagina - 1) * p_limite) b), '[]'::jsonb),
  'paginacion', _api_meta((select count(*) from base), p_pagina, p_limite))
$$;

create or replace function public.api_v2_cliente(p_tipo text, p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tipo', t.tipo, 'id', t.id, 'nombre', t.nombre, 'email', t.email, 'telefono', t.telefono,
    'direccion', t.direccion, 'cargo', cl.cargo, 'ingreso_promedio', cl.ingreso_promedio::float8,
    'moroso', cl.moroso = 1, 'con_credito', cl.con_credito = 1, 'fecha_ingreso', cl.fecha_ingreso,
    'retirado', cl.retirado = 1, 'pagaduria', pa.nombre,
    'creditos_activos', coalesce((
      select jsonb_agg(jsonb_build_object('consecutivo', c.consecutivo, 'estado', c.estado, 'fecha_desembolso', c.fecha_desembolso,
        'monto_solicitado', s.monto_solicitado::float8, 'tiempo_meses', s.tiempo_meses, 'linea', lc.nombre,
        'saldo_actual', u.saldo::float8) order by c.consecutivo)
      from creditos c join solicitudes s on s.consecutivo = c.solicitud
      join lineas_creditos lc on lc.id = s.linea_credito
      left join _api_ultimo_pago u on u.credito = c.consecutivo
      where s.tipo_cliente = cl.tipo and s.id_cliente = cl.id and c.estado in (2,3,4)), '[]'::jsonb))
  from clientes cl
  join terceros t on t.tipo = cl.tipo and t.id = cl.id
  left join pagadurias pa on pa.tipo = cl.tipo_pagaduria and pa.id = cl.id_pagaduria
  where cl.tipo = p_tipo and cl.id = p_id
  limit 1
$$;

-- ── Catálogos ───────────────────────────────────────────────────────────────
create or replace function public.api_v2_pagadurias() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', pa.tipo, 'id', pa.id, 'nombre', pa.nombre, 'ciudad', pa.ciudad,
    'telefono', pa.telefono, 'email', pa.email, 'activo', pa.activo = 1,
    'total_clientes', (select count(distinct cl.id) from clientes cl where cl.tipo_pagaduria = pa.tipo and cl.id_pagaduria = pa.id and cl.retirado = 0),
    'clientes_morosos', (select count(distinct cl.id) from clientes cl where cl.tipo_pagaduria = pa.tipo and cl.id_pagaduria = pa.id and cl.moroso = 1))
    order by pa.nombre), '[]'::jsonb)
  from pagadurias pa
$$;

create or replace function public.api_v2_pagaduria(p_tipo text, p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tipo', pa.tipo, 'id', pa.id, 'nombre', pa.nombre, 'direccion', pa.direccion, 'ciudad', pa.ciudad,
    'telefono', pa.telefono, 'email', pa.email, 'activo', pa.activo = 1,
    'total_clientes', (select count(distinct cl.id) from clientes cl where cl.tipo_pagaduria = pa.tipo and cl.id_pagaduria = pa.id and cl.retirado = 0),
    'clientes_morosos', (select count(distinct cl.id) from clientes cl where cl.tipo_pagaduria = pa.tipo and cl.id_pagaduria = pa.id and cl.moroso = 1),
    'lineas_habilitadas', coalesce((
      select jsonb_agg(jsonb_build_object('id', lc.id, 'nombre', lc.nombre, 'interes', lc.interes::float8,
        'plazo_minimo', lc.plazo_minimo, 'plazo_maximo', lc.plazo_maximo, 'minimo_prestamo', lc.minimo_prestamo::float8,
        'maximo_prestamo', lc.maximo_prestamo::float8, 'periodicidad', lc.periodicidad,
        'periodicidad_texto', case when lc.periodicidad = 0 then 'Quincenal' else 'Mensual' end) order by lc.nombre)
      from pagadurias_lineas_credito pl join lineas_creditos lc on lc.id = pl.linea_credito
      where pl.tipo_pagaduria = pa.tipo and pl.id_pagaduria = pa.id), '[]'::jsonb))
  from pagadurias pa where pa.tipo = p_tipo and pa.id = p_id limit 1
$$;

create or replace function public.api_v2_lineas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'interes', interes::float8, 'seguro', seguro::float8,
    'fianza', fianza::float8, 'corretaje', corretaje::float8, 'minimo_prestamo', minimo_prestamo::float8,
    'maximo_prestamo', maximo_prestamo::float8, 'plazo_minimo', plazo_minimo, 'plazo_maximo', plazo_maximo,
    'periodicidad', periodicidad, 'directo', directo = 1, 'cobro_seguro', cobro_seguro <> 0,
    'periodicidad_texto', case when periodicidad = 0 then 'Quincenal' else 'Mensual' end) order by nombre), '[]'::jsonb)
  from lineas_creditos
$$;

create or replace function public.api_v2_tasa_usura() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'vigente', (select jsonb_build_object('tasa', tasa::float8, 'fecha_actualizacion', fecha_actualizacion) from tasa_usura where id = 1),
    'historial', coalesce((select jsonb_agg(jsonb_build_object('tasa', tasa::float8, 'mes', mes, 'anio', anio, 'fuente', fuente::text)
                                            order by anio desc, mes desc)
                           from (select * from tasa_usura_historial order by anio desc, mes desc limit 24) h), '[]'::jsonb))
$$;

create or replace function public.api_v2_terceros(p_rol text) returns jsonb
language sql stable security definer set search_path = public as $$
  with x as (
    select 'seguro' as rol, s.tipo, s.id, s.activo from terceros_seguro s
    union all select 'fianza', f.tipo, f.id, f.activo from terceros_fianza f
    union all select 'corretaje', c.tipo, c.id, c.activo from terceros_corretaje c
  ), roles(rol, orden) as (values ('seguro', 1), ('fianza', 2), ('corretaje', 3))
  select jsonb_object_agg(r.rol, coalesce((
    select jsonb_agg(jsonb_build_object('tipo', x.tipo, 'id', x.id, 'nombre', t.nombre, 'telefono', t.telefono,
                                        'email', t.email, 'direccion', t.direccion, 'activo', x.activo = 1) order by t.nombre)
    from x join terceros t on t.tipo = x.tipo and t.id = x.id where x.rol = r.rol), '[]'::jsonb))
  from roles r where p_rol is null or r.rol = p_rol
$$;

-- ── Permisos: solo el servidor ──────────────────────────────────────────────
do $$ declare f record; begin
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'api\_v2\_%' or p.proname like '\_api\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    execute format('grant execute on function %s to service_role', f.firma);
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
