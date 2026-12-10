-- AYA Inversiones · 0074 · Resumen: saldo de cartera separado en capital, corretaje y fianza
-- Requiere 0072 (abonos_extraordinarios) y 0073 (resumen_mes). Solo lectura: no cambia datos.
--
-- El saldo de un crédito incluye el capital desembolsado más el corretaje y la fianza financiados
-- (valor del pagaré). Como en el informe de saldo de cartera (corretaje_pendiente), lo pendiente de
-- corretaje y de fianza se reparte en línea recta por cuotas:
--   pendiente = valor ÷ cuotas del plan × cuotas que faltan   (sin contar abonos extraordinarios)
-- y el capital es el resto del saldo. Capital + corretaje + fianza = saldo.

create or replace function public.cargos_pendientes(p_credito int, p_saldo numeric, p_periodo int,
                                                    out corretaje numeric, out fianza numeric)
language sql stable parallel safe set search_path = public as $$
  with d as (
    select s.valor_corretaje, s.valor_fianza,
           greatest(s.tiempo_meses - coalesce(p_periodo, 0), 0) as restantes,
           (select count(*) from tablas_amortizacion ta where ta.solicitud = c.solicitud and ta.periodo > 0)
             - abonos_extraordinarios(c.consecutivo) as total
    from creditos c join solicitudes s on s.consecutivo = c.solicitud
    where c.consecutivo = p_credito
  ), v as (
    select case when total > 0 then coalesce(valor_corretaje, 0) / total * restantes else 0 end as cor,
           case when total > 0 then coalesce(valor_fianza, 0) / total * restantes else 0 end as fia
    from d
  )
  select round(least(greatest(cor, 0), greatest(p_saldo, 0)), 2),
         round(least(greatest(fia, 0), greatest(p_saldo - least(greatest(cor, 0), greatest(p_saldo, 0)), 0)), 2)
  from v
$$;

-- ── Resumen general (definición de 0005) + capital/corretaje/fianza de la cartera ──
create or replace function public.resumen_panel()
returns jsonb language sql stable security definer set search_path = public as $$
with hoy as (select (now() at time zone 'America/Bogota')::date as d),
activos as (
  select v.*, pc.corretaje as corretaje_pend, pc.fianza as fianza_pend
  from v_creditos v
  cross join lateral cargos_pendientes(v.consecutivo, v.saldo, v.periodo_ultimo_pago) pc
  where v.estado in (2, 3, 4) and coalesce(v.saldo, 0) > 0
),
mora as (select * from activos where en_mora)
select jsonb_build_object(
  'hoy', (select d from hoy),
  'cartera', (select coalesce(sum(saldo), 0) from activos),
  'cartera_corretaje', (select coalesce(sum(corretaje_pend), 0) from activos),
  'cartera_fianza', (select coalesce(sum(fianza_pend), 0) from activos),
  'cartera_capital', (select coalesce(sum(saldo - corretaje_pend - fianza_pend), 0) from activos),
  'activos', (select count(*) from activos),
  'en_mora', (select count(*) from mora),
  'saldo_mora', (select coalesce(sum(saldo), 0) from mora),
  'recaudo_mes', (select coalesce(sum(amortizacion_cuota), 0) from pagos, hoy
                  where periodo > 0 and fecha >= date_trunc('month', hoy.d)::date),
  'pagos_mes', (select count(*) from pagos, hoy where periodo > 0 and fecha >= date_trunc('month', hoy.d)::date),
  'desembolsos_mes', (select coalesce(sum(s.monto_solicitado), 0) from creditos c
                      join solicitudes s on s.consecutivo = c.solicitud, hoy
                      where c.estado in (2, 3, 4, 5) and c.fecha_desembolso >= date_trunc('month', hoy.d)::date),
  'creditos_mes', (select count(*) from creditos c, hoy
                   where c.estado in (2, 3, 4, 5) and c.fecha_desembolso >= date_trunc('month', hoy.d)::date),
  'solicitudes_pendientes', (select count(*) from solicitudes where estado in (0, 3)),
  'creditos_por_desembolsar', (select count(*) from creditos where estado in (0, 1)),
  'recaudo_meses', coalesce((
    select jsonb_agg(jsonb_build_object('mes', mes, 'total', total, 'pagos', n) order by mes)
    from (
      select to_char(date_trunc('month', p.fecha), 'YYYY-MM') as mes, sum(p.amortizacion_cuota) as total, count(*) as n
      from pagos p, hoy
      where p.periodo > 0 and p.fecha >= (date_trunc('month', hoy.d) - interval '11 months')::date
      group by 1
    ) x
  ), '[]'::jsonb),
  'por_pagaduria', coalesce((
    select jsonb_agg(jsonb_build_object('pagaduria', pagaduria, 'creditos', n, 'saldo', saldo, 'en_mora', en_mora,
                                        'capital', capital, 'corretaje', corretaje, 'fianza', fianza) order by saldo desc)
    from (
      select a.pagaduria, count(*) as n, sum(a.saldo) as saldo,
             count(*) filter (where a.en_mora) as en_mora,
             sum(a.saldo - a.corretaje_pend - a.fianza_pend) as capital,
             sum(a.corretaje_pend) as corretaje, sum(a.fianza_pend) as fianza
      from activos a group by 1
    ) x
  ), '[]'::jsonb),
  'mas_atrasados', coalesce((
    select jsonb_agg(jsonb_build_object('credito', consecutivo, 'cliente', cliente, 'pagaduria', pagaduria,
                                        'saldo', saldo, 'dias', dias_sin_pago, 'ultimo_pago', fecha_ultimo_pago) order by dias_sin_pago desc)
    from (select * from mora order by dias_sin_pago desc limit 8) x
  ), '[]'::jsonb)
);
$$;

-- ── Resumen de un mes (definición de 0073) + capital/corretaje/fianza de la cartera al cierre ──
create or replace function public.resumen_mes(p_mes date)
returns jsonb language sql stable security definer set search_path = public as $$
with r as (
  select date_trunc('month', p_mes)::date as ini,
         least((date_trunc('month', p_mes) + interval '1 month - 1 day')::date,
               (now() at time zone 'America/Bogota')::date) as fin
),
pm as (
  select p.amortizacion_cuota, p.capital, p.intereses, p.seguro, p.extraordinario, p.fecha,
         s.tipo_pagaduria, s.id_pagaduria
  from pagos p
  join creditos c on c.consecutivo = p.credito
  join solicitudes s on s.consecutivo = c.solicitud, r
  where p.periodo > 0 and p.fecha between r.ini and r.fin
),
des as (
  select c.consecutivo, s.monto_solicitado, s.tipo_pagaduria, s.id_pagaduria
  from creditos c join solicitudes s on s.consecutivo = c.solicitud, r
  where c.estado not in (0, 1, 6) and c.fecha_desembolso between r.ini and r.fin
),
cierre as (
  select c.consecutivo, s.tipo_pagaduria, s.id_pagaduria, up.saldo,
         pc.corretaje as corretaje_pend, pc.fianza as fianza_pend,
         (r.fin - up.fecha) > coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad)) as en_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  cross join r
  join lateral (
    select p.saldo, p.fecha, p.periodo from pagos p
    where p.credito = c.consecutivo and p.fecha <= r.fin
    order by p.periodo desc limit 1
  ) up on true
  cross join lateral cargos_pendientes(c.consecutivo, up.saldo, up.periodo) pc
  where c.estado not in (0, 1, 6) and c.fecha_desembolso <= r.fin and up.saldo > 0
)
select jsonb_build_object(
  'ini', r.ini,
  'fin', r.fin,
  'recaudo', (select coalesce(sum(amortizacion_cuota), 0) from pm),
  'pagos', (select count(*) from pm where not extraordinario),
  'capital', (select coalesce(sum(capital), 0) from pm),
  'intereses', (select coalesce(sum(intereses), 0) from pm),
  'seguro', (select coalesce(sum(seguro), 0) from pm),
  'abonos', (select coalesce(sum(amortizacion_cuota), 0) from pm where extraordinario),
  'abonos_n', (select count(*) from pm where extraordinario),
  'recaudo_q1', (select coalesce(sum(amortizacion_cuota), 0) from pm where extract(day from fecha) <= 15),
  'recaudo_q2', (select coalesce(sum(amortizacion_cuota), 0) from pm where extract(day from fecha) > 15),
  'desembolsos', (select coalesce(sum(monto_solicitado), 0) from des),
  'creditos_nuevos', (select count(*) from des),
  'solicitudes', (select count(*) from solicitudes, r where fecha_solicitud between r.ini and r.fin),
  'cartera', (select coalesce(sum(saldo), 0) from cierre),
  'cartera_corretaje', (select coalesce(sum(corretaje_pend), 0) from cierre),
  'cartera_fianza', (select coalesce(sum(fianza_pend), 0) from cierre),
  'cartera_capital', (select coalesce(sum(saldo - corretaje_pend - fianza_pend), 0) from cierre),
  'activos', (select count(*) from cierre),
  'saldo_mora', (select coalesce(sum(saldo), 0) from cierre where en_mora),
  'en_mora', (select count(*) from cierre where en_mora),
  'por_pagaduria', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.recaudo desc, x.cartera desc)
    from (
      select pg.nombre as pagaduria,
             (select coalesce(sum(amortizacion_cuota), 0) from pm where pm.tipo_pagaduria = pg.tipo and pm.id_pagaduria = pg.id) as recaudo,
             (select count(*) from pm where pm.tipo_pagaduria = pg.tipo and pm.id_pagaduria = pg.id) as pagos,
             (select coalesce(sum(monto_solicitado), 0) from des where des.tipo_pagaduria = pg.tipo and des.id_pagaduria = pg.id) as desembolsos,
             (select coalesce(sum(saldo), 0) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id) as cartera,
             (select coalesce(sum(saldo - corretaje_pend - fianza_pend), 0) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id) as capital,
             (select coalesce(sum(corretaje_pend), 0) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id) as corretaje,
             (select coalesce(sum(fianza_pend), 0) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id) as fianza,
             (select count(*) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id and cierre.en_mora) as en_mora
      from pagadurias pg
    ) x
    where x.recaudo > 0 or x.desembolsos > 0 or x.cartera > 0
  ), '[]'::jsonb)
)
from r
$$;

revoke all on function public.resumen_panel() from public, anon, authenticated;
grant execute on function public.resumen_panel() to service_role;
revoke all on function public.resumen_mes(date) from public, anon, authenticated;
grant execute on function public.resumen_mes(date) to service_role;
notify pgrst, 'reload schema';
