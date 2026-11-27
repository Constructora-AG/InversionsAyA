-- AYA Inversiones · 0022 · Pagos con pagaduría (código) para exportaciones por pagaduría.
create or replace view public.v_reporte_pagos as
select
  p.id, p.credito, p.periodo, p.fecha, p.interes, p.intereses, p.capital, p.seguro, p.amortizacion_cuota, p.saldo,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria
from public.pagos p
join public.creditos c on c.consecutivo = p.credito
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria;

revoke all on public.v_reporte_pagos from anon, authenticated, public;
grant select on public.v_reporte_pagos to service_role;
notify pgrst, 'reload schema';
