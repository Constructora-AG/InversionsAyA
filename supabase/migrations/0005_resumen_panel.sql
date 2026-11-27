-- AYA Inversiones · 0005 · Indicadores del tablero (requiere v_creditos de 0002: dias_sin_pago, en_mora)
-- La mora se calcula al día (días desde el último pago > 15 quincenal / 30 mensual),
-- no depende de la bandera clientes.moroso, que solo se actualizaba al registrar pagos.

create or replace function public.resumen_panel()
returns jsonb language sql stable security definer set search_path = public as $$
with hoy as (select (now() at time zone 'America/Bogota')::date as d),
activos as (
  select v.* from v_creditos v where v.estado in (2, 3, 4) and coalesce(v.saldo, 0) > 0
),
mora as (select * from activos where en_mora)
select jsonb_build_object(
  'hoy', (select d from hoy),
  'cartera', (select coalesce(sum(saldo), 0) from activos),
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
    select jsonb_agg(jsonb_build_object('pagaduria', pagaduria, 'creditos', n, 'saldo', saldo, 'en_mora', en_mora) order by saldo desc)
    from (
      select a.pagaduria, count(*) as n, sum(a.saldo) as saldo,
             count(*) filter (where a.en_mora) as en_mora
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

revoke all on function public.resumen_panel() from public, anon, authenticated;
grant execute on function public.resumen_panel() to service_role;
notify pgrst, 'reload schema';
