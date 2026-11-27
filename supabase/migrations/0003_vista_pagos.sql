-- AYA Inversiones · 0003 · Pagos con cliente y pagaduría
create or replace view public.v_pagos as
select
  p.id, p.credito, p.periodo, p.fecha, p.amortizacion_cuota, p.intereses, p.capital, p.seguro, p.saldo, p.interes,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, pg.nombre as pagaduria, s.periodicidad
from public.pagos p
join public.creditos c on c.consecutivo = p.credito
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria;

revoke all on public.v_pagos from anon, authenticated, public;
grant select on public.v_pagos to service_role;
notify pgrst, 'reload schema';
