-- AYA Inversiones · 0073 · Resumen del tablero por mes
-- Requiere 0071 (dias_gracia_mora, pagadurias.dias_gracia_mora) y 0072 (pagos.extraordinario).
-- Solo lectura: una función nueva, no cambia datos ni otras funciones.
--
-- resumen_mes('AAAA-MM-01'): lo que pasó en el mes (recaudo, desembolsos, solicitudes) y cómo quedó
-- la cartera al cierre (último día del mes, o hoy si es el mes en curso). El cierre se reconstruye con
-- los pagos registrados hasta esa fecha: saldo = el del último pago a esa fecha; en mora si los días
-- entre ese pago y el cierre superan el plazo de mora de la pagaduría (o el general por periodicidad).
-- Se excluyen los créditos sin desembolsar (0, 1) y anulados (6).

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
         (r.fin - up.fecha) > coalesce(pg.dias_gracia_mora, dias_gracia_mora(s.periodicidad)) as en_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  join pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
  cross join r
  join lateral (
    select p.saldo, p.fecha from pagos p
    where p.credito = c.consecutivo and p.fecha <= r.fin
    order by p.periodo desc limit 1
  ) up on true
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
             (select count(*) from cierre where cierre.tipo_pagaduria = pg.tipo and cierre.id_pagaduria = pg.id and cierre.en_mora) as en_mora
      from pagadurias pg
    ) x
    where x.recaudo > 0 or x.desembolsos > 0 or x.cartera > 0
  ), '[]'::jsonb)
)
from r
$$;

revoke all on function public.resumen_mes(date) from public, anon, authenticated;
grant execute on function public.resumen_mes(date) to service_role;
notify pgrst, 'reload schema';
