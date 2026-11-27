-- AYA Inversiones · 0021 · Vistas para exportaciones de solicitudes y créditos.
-- Usan LEFT JOIN en banco y terceros: el original usaba INNER JOIN y omitía en
-- silencio los registros sin banco o sin tercero asignado.

create or replace view public.v_reporte_solicitudes as
select
  s.consecutivo, s.estado, s.fecha_solicitud, s.fecha_revision, s.linea_credito, l.nombre as linea,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, cl.cargo,
  s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria,
  s.monto_solicitado, s.tiempo_meses, s.interes, s.corretaje, s.fianza, s.seguro, s.cobro_seguro,
  s.periodicidad, s.directo, s.ingreso_promedio,
  s.valor_pagare, s.valor_cuota, s.valor_corretaje, s.valor_fianza,
  s.banco, b.nombre as nombre_banco, s.cuenta, s.tipo_cuenta,
  s.tipo_corretaje, s.id_corretaje, tc.nombre as tercero_corretaje,
  s.tipo_fianza, s.id_fianza, tf.nombre as tercero_fianza,
  s.tipo_seguro, s.id_seguro, ts.nombre as tercero_seguro
from public.solicitudes s
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
left join public.clientes cl on cl.tipo = s.tipo_cliente and cl.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
join public.lineas_creditos l on l.id = s.linea_credito
left join public.bancos b on b.id = s.banco
left join public.terceros tc on tc.tipo = s.tipo_corretaje and tc.id = s.id_corretaje
left join public.terceros tf on tf.tipo = s.tipo_fianza and tf.id = s.id_fianza
left join public.terceros ts on ts.tipo = s.tipo_seguro and ts.id = s.id_seguro;

create or replace view public.v_reporte_creditos as
select
  c.consecutivo, c.solicitud, c.estado, c.fecha, c.fecha_desembolso, c.ultima_cuota,
  r.fecha_solicitud, r.linea_credito, r.linea, r.tipo_cliente, r.id_cliente, r.cliente,
  r.tipo_pagaduria, r.id_pagaduria, r.pagaduria,
  r.monto_solicitado, r.tiempo_meses, r.interes, r.corretaje, r.fianza, r.seguro, r.cobro_seguro,
  r.periodicidad, r.directo, r.valor_pagare, r.valor_cuota, r.valor_corretaje, r.valor_fianza,
  r.nombre_banco, r.cuenta, r.tipo_cuenta,
  r.tipo_corretaje, r.id_corretaje, r.tercero_corretaje,
  r.tipo_fianza, r.id_fianza, r.tercero_fianza,
  r.tipo_seguro, r.id_seguro, r.tercero_seguro
from public.creditos c
join public.v_reporte_solicitudes r on r.consecutivo = c.solicitud;

revoke all on public.v_reporte_solicitudes, public.v_reporte_creditos from anon, authenticated, public;
grant select on public.v_reporte_solicitudes, public.v_reporte_creditos to service_role;
notify pgrst, 'reload schema';
