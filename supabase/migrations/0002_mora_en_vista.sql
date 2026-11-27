-- AYA Inversiones · 0002 · Días sin pago y mora calculada al día en v_creditos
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
   and ((now() at time zone 'America/Bogota')::date - up.fecha) > case when s.periodicidad = 0 then 15 else 30 end) as en_mora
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
notify pgrst, 'reload schema';
