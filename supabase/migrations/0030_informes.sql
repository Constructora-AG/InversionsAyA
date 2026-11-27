-- AYA Inversiones · 0030 · Informes (réplica de administrador/modelos/informes.php)
-- Todas devuelven jsonb (un solo valor) para no toparse con el límite de filas de PostgREST.
-- Los cálculos que en PHP se hacían en bucle (mora, saldo de cartera, proyección) se
-- completan en src/lib/informes/datos.ts a partir de inf_creditos_activos().

-- Cuotas totales por solicitud, como el subquery `tc` del informe contable:
-- crédito terminado → cuotas realmente pagadas; si no → filas del plan (periodo > 0).
create or replace function public._inf_total_cuotas_contable()
returns table (solicitud int, total_cuotas bigint)
language sql stable security definer set search_path = public as $$
  select c3.solicitud,
         case when max(c3.estado) = 5 then count(distinct p3.periodo)
              else coalesce(max(ta3.total_cuotas_ta), 0) end
  from creditos c3
  left join pagos p3 on p3.credito = c3.consecutivo and p3.periodo > 0
  left join (select t.solicitud, count(*) as total_cuotas_ta from tablas_amortizacion t where t.periodo > 0 group by t.solicitud) ta3
         on ta3.solicitud = c3.solicitud
  group by c3.solicitud
$$;

-- Resumen de cartera: cantidad y monto desembolsado por estado del crédito.
create or replace function public.inf_resumen_cartera()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('estado', estado, 'cantidad', cantidad, 'monto', monto) order by estado), '[]')
  from (
    select c.estado, count(*) as cantidad, coalesce(sum(s.monto_solicitado), 0) as monto
    from creditos c join solicitudes s on s.consecutivo = c.solicitud
    group by c.estado
  ) x
$$;

-- Créditos activos (2,3,4) con su último pago: base de mora, saldo de cartera y proyección.
create or replace function public.inf_creditos_activos()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]')
  from (
    select c.consecutivo, c.estado, s.periodicidad, s.monto_solicitado, s.tiempo_meses, s.interes,
           s.seguro, s.cobro_seguro, s.valor_cuota, s.valor_corretaje, c.fecha_desembolso,
           t.tipo as tipo_cliente, t.id as id_cliente, t.nombre as nombre_cliente,
           pg.tipo as tipo_pagaduria, pg.id as id_pagaduria, pg.nombre as nombre_pagaduria,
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

-- Rentabilidad por línea. monto_total = suma de montos por crédito (sin duplicar).
-- monto_total_php = valor que mostraba el PHP (el LEFT JOIN con pagos multiplicaba el
-- monto por el número de pagos); se expone solo para trazabilidad.
create or replace function public.inf_rentabilidad()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.monto_total desc), '[]')
  from (
    select lc.nombre as linea,
           count(distinct c.consecutivo) as cantidad_creditos,
           (select coalesce(sum(s2.monto_solicitado), 0) from creditos c2
              join solicitudes s2 on s2.consecutivo = c2.solicitud
             where s2.linea_credito = lc.id and c2.estado not in (0, 6)) as monto_total,
           coalesce(sum(s.monto_solicitado), 0) as monto_total_php,
           coalesce(sum(p.intereses), 0) as intereses_cobrados,
           coalesce(sum(p.seguro), 0) as seguros_cobrados
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join lineas_creditos lc on lc.id = s.linea_credito
    left join pagos p on p.credito = c.consecutivo
    where c.estado not in (0, 6)
    group by lc.id, lc.nombre
  ) x
$$;

-- KPI: cartera total activa (saldo del último pago, estados 2-4) y número de créditos activos.
create or replace function public.inf_cartera_kpi()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cartera_total', (
      select coalesce(sum(p.saldo), 0) from pagos p
      join (select credito, max(periodo) as max_p from pagos group by credito) lp
        on lp.credito = p.credito and lp.max_p = p.periodo
      join creditos c on c.consecutivo = p.credito
      where c.estado in (2, 3, 4)),
    'creditos_activos', (select count(*) from creditos where estado in (2, 3, 4))
  )
$$;

-- Tasa de recuperación: capital recuperado en [fi, ff] / cartera activa antes de fi.
create or replace function public.inf_tasa_recuperacion(p_fi date, p_ff date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'capital_recuperado', (select coalesce(sum(capital), 0) from pagos where fecha between p_fi and p_ff and periodo > 0),
    'cartera_inicial', (
      select coalesce(sum(p.saldo), 0) from pagos p
      join (select credito, max(periodo) as max_p from pagos where fecha < p_fi group by credito) lp
        on lp.credito = p.credito and lp.max_p = p.periodo
      join creditos c on c.consecutivo = p.credito
      where c.estado in (2, 3, 4))
  )
$$;

-- Informe contable: resumen por pagaduría de los pagos en [fi, ff].
create or replace function public.inf_contable(p_fi date, p_ff date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre_pagaduria), '[]')
  from (
    select pg.nombre as nombre_pagaduria, pg.tipo as tipo_pagaduria, pg.id as id_pagaduria,
           count(distinct c.consecutivo) as cantidad_creditos,
           coalesce(sum(p.capital), 0) as capital_bruto,
           coalesce(sum(p.intereses), 0) as intereses,
           coalesce(sum(p.seguro), 0) as seguros,
           coalesce(sum(p.amortizacion_cuota), 0) as total_cuotas,
           coalesce(sum(case when tc.total_cuotas > 0 then s.valor_corretaje / tc.total_cuotas else 0 end), 0) as corretaje_mensual
    from pagos p
    join creditos c on c.consecutivo = p.credito
    join solicitudes s on s.consecutivo = c.solicitud
    join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    left join _inf_total_cuotas_contable() tc on tc.solicitud = s.consecutivo
    where p.fecha between p_fi and p_ff and p.periodo > 0
    group by pg.tipo, pg.id, pg.nombre
  ) x
$$;

-- Detalle contable: cada pago con su corretaje proporcional (redondeado a 2 decimales).
create or replace function public.inf_contable_detalle(p_fi date, p_ff date, p_tipo_pag text default null, p_id_pag text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre_pagaduria, x.consecutivo, x.periodo), '[]')
  from (
    select c.consecutivo, t.nombre as nombre_cliente, pg.nombre as nombre_pagaduria, lc.nombre as nombre_linea,
           p.fecha, p.periodo, p.capital, p.intereses, p.seguro, p.amortizacion_cuota, p.saldo,
           lc.corretaje_anual,
           round(case when tc.total_cuotas > 0 then s.valor_corretaje / tc.total_cuotas else 0 end, 2) as corretaje_mensual
    from pagos p
    join creditos c on c.consecutivo = p.credito
    join solicitudes s on s.consecutivo = c.solicitud
    join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    left join _inf_total_cuotas_contable() tc on tc.solicitud = s.consecutivo
    where p.fecha between p_fi and p_ff and p.periodo > 0
      and (p_tipo_pag is null or p_id_pag is null or (pg.tipo = p_tipo_pag and pg.id = p_id_pag))
  ) x
$$;

-- Informe final de mes: cuotas pendientes del plan, fechadas desde el último pago real
-- + (periodo − último periodo) × 15/30 días, dentro de [fi, ff].
create or replace function public.inf_cierre_mes(p_fi date, p_ff date, p_tipo_pag text default null, p_id_pag text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha_proyectada, x.nombre_pagaduria, x.consecutivo, x.periodo), '[]')
  from (
    select c.consecutivo, t.nombre as nombre_cliente,
           pg.tipo as tipo_pagaduria, pg.id as id_pagaduria, pg.nombre as nombre_pagaduria,
           lc.nombre as nombre_linea, ta.periodo,
           ta.amortizacion_cuota as cuota, ta.capital, ta.intereses, ta.seguro, ta.saldo,
           round(case when coalesce(tcs.total_cuotas_ta, 0) > 0 then s.valor_corretaje / tcs.total_cuotas_ta else 0 end, 2) as corretaje,
           (lp.fecha_ultimo + (ta.periodo - lp.max_periodo) * case when s.periodicidad = 0 then 15 else 30 end) as fecha_proyectada
    from tablas_amortizacion ta
    join creditos c on c.consecutivo = ta.credito
    join solicitudes s on s.consecutivo = c.solicitud
    join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
    join lineas_creditos lc on lc.id = s.linea_credito
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    left join (select t2.solicitud, count(*) as total_cuotas_ta from tablas_amortizacion t2 where t2.periodo > 0 group by t2.solicitud) tcs
           on tcs.solicitud = s.consecutivo
    join (
      select p.credito, p.periodo as max_periodo, p.fecha as fecha_ultimo from pagos p
      join (select credito, max(periodo) as mp from pagos group by credito) m on m.credito = p.credito and m.mp = p.periodo
    ) lp on lp.credito = ta.credito
    where c.estado in (2, 3, 4)
      and ta.periodo > lp.max_periodo
      and ta.amortizacion_cuota > 0
      and lp.fecha_ultimo is not null
      and (p_tipo_pag is null or p_id_pag is null or (pg.tipo = p_tipo_pag and pg.id = p_id_pag))
  ) x
  where x.fecha_proyectada between p_fi and p_ff
$$;

-- Próximos a vencer: créditos cuya siguiente cuota (último pago + 15/30 días) cae en [hoy, hasta].
create or replace function public.inf_proximos_vencer(p_hoy date, p_hasta date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha_ultimo_pago), '[]')
  from (
    select c.consecutivo, c.ultima_cuota, s.tiempo_meses, s.periodicidad, t.nombre as nombre_cliente,
           pg.nombre as nombre_pagaduria,
           pl.fecha as fecha_ultimo_pago, pl.saldo,
           (p_hasta - pl.fecha) as dias_para_vencer,
           (pl.fecha + case when s.periodicidad = 0 then 15 else 30 end) as fecha_vence
    from creditos c
    join solicitudes s on s.consecutivo = c.solicitud
    join terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
    join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
    join lateral (select p.fecha, p.saldo from pagos p where p.credito = c.consecutivo order by p.periodo desc limit 1) pl on true
    where c.estado in (2, 3, 4) and pl.saldo > 0
      and (pl.fecha + case when s.periodicidad = 0 then 15 else 30 end) between p_hoy and p_hasta
  ) x
$$;

-- Pagadurías para los filtros.
create or replace function public.inf_pagadurias()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'id', id, 'nombre', nombre) order by nombre), '[]') from pagadurias
$$;

do $$ declare fn text; begin
  foreach fn in array array[
    '_inf_total_cuotas_contable()', 'inf_resumen_cartera()', 'inf_creditos_activos()', 'inf_rentabilidad()',
    'inf_cartera_kpi()', 'inf_tasa_recuperacion(date,date)', 'inf_contable(date,date)',
    'inf_contable_detalle(date,date,text,text)', 'inf_cierre_mes(date,date,text,text)',
    'inf_proximos_vencer(date,date)', 'inf_pagadurias()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
