-- AYA Inversiones · 0072 · Cuotas extraordinarias en la base de datos
-- Requiere 0071 (plazo de mora): redefine v_creditos e inf_creditos_activos tal como quedaron allí.
--
-- 1) Extraordinarias PACTADAS con la solicitud: tabla solicitudes_extraordinarias (fecha y valor)
--    y solicitudes.primera_cuota (fecha de la primera cuota, para ubicarlas entre las cuotas).
--    Son lo acordado al firmar; al recibir cada una se registra como abono extraordinario.
-- 2) Un abono ya no cuenta como cuota. pagos.periodo sigue siendo el orden interno del pago
--    (registrar_pago, recalcular_credito y eliminar_pago dependen de que no tenga huecos), pero las
--    vistas exponen el número de cuota real (numero_cuota: sin contar abonos; null en un abono) y
--    cuántos abonos lleva el crédito (abonos_extraordinarios). Cuotas pagadas = período − abonos;
--    plazo en cuotas = tiempo_meses − abonos (tras un abono, tiempo_meses = período del abono + cuotas restantes).
-- 3) La marca de abono queda en pagos.extraordinario, escrita por registrar_pago en el mismo paso
--    que el pago. Los abonos anteriores se marcan desde la bitácora («Abono extraordinario en el crédito N: pago #ID»).

-- ── 3) Marca de abono en pagos ──
alter table public.pagos add column if not exists extraordinario boolean not null default false;
comment on column public.pagos.extraordinario is
  'Abono extraordinario a capital: no es una cuota (no lleva número de cuota). Lo escribe registrar_pago.';

update public.pagos p set extraordinario = true
where not p.extraordinario
  and exists (select 1 from public.log l
              where l.modulo = 'Pagos' and l.extra = p.id::text
                and l.accion like 'Abono extraordinario en el crédito ' || p.credito || ':%');

create index if not exists pagos_abonos_idx on public.pagos (credito, periodo) where extraordinario;

-- Número de cuota real de un pago: su período menos los abonos anteriores (null si es un abono).
create or replace function public.numero_cuota(p_credito int, p_periodo int, p_extraordinario boolean)
returns int language sql stable parallel safe set search_path = public as $$
  select case when p_extraordinario then null
              else p_periodo - (select count(*)::int from pagos a
                                where a.credito = p_credito and a.extraordinario and a.periodo < p_periodo) end
$$;

create or replace function public.abonos_extraordinarios(p_credito int)
returns int language sql stable parallel safe set search_path = public as $$
  select count(*)::int from pagos where credito = p_credito and extraordinario
$$;

drop function if exists public.registrar_pago(int,int,date,numeric,int,numeric,numeric,numeric,numeric,numeric,boolean,text);
create or replace function public.registrar_pago(
  p_credito int, p_periodo_anterior int, p_fecha date, p_interes numeric, p_periodo int,
  p_intereses numeric, p_valor numeric, p_saldo numeric, p_capital numeric, p_seguro numeric,
  p_terminado boolean, p_usuario text, p_extraordinario boolean default false
) returns int language plpgsql security definer set search_path = public as $$
declare v_ult int; v_estado int; v_id int; v_tipo text; v_cli text;
begin
  select c.estado, s.tipo_cliente, s.id_cliente into v_estado, v_tipo, v_cli
  from creditos c join solicitudes s on s.consecutivo = c.solicitud
  where c.consecutivo = p_credito for update of c;
  if not found then raise exception 'El crédito % no existe', p_credito; end if;
  if v_estado not in (2, 3, 4) then raise exception 'El crédito % no está activo (estado %)', p_credito, v_estado; end if;

  select max(periodo) into v_ult from pagos where credito = p_credito;
  if v_ult is distinct from p_periodo_anterior then
    raise exception 'Se registró otro pago en este crédito mientras tanto. Recargue e intente de nuevo.';
  end if;

  update creditos set ultima_cuota = p_periodo + 1 where consecutivo = p_credito;

  insert into pagos (credito, fecha, interes, periodo, intereses, amortizacion_cuota, saldo, capital, seguro, extraordinario)
  values (p_credito, p_fecha, p_interes, p_periodo, p_intereses, p_valor, p_saldo, p_capital, p_seguro, coalesce(p_extraordinario, false))
  returning id into v_id;

  if p_terminado then
    update creditos set estado = 5 where consecutivo = p_credito;
    update clientes set con_credito = 0 where tipo = v_tipo and id = v_cli;
  end if;

  perform actualizar_moroso(v_tipo, v_cli);

  insert into log (usuario, modulo, accion, extra, fecha)
  values (p_usuario, 'Pagos',
          case when p_extraordinario
               then 'Abono extraordinario en el crédito ' || p_credito || ': pago #' || v_id
               else 'Se ha insertado el pago #' || v_id || ' en el crédito con consecutivo: ' || p_credito end,
          v_id::text, now() at time zone 'utc');
  return v_id;
end $$;

revoke all on function public.registrar_pago(int,int,date,numeric,int,numeric,numeric,numeric,numeric,numeric,boolean,text,boolean) from public, anon, authenticated;
grant execute on function public.registrar_pago(int,int,date,numeric,int,numeric,numeric,numeric,numeric,numeric,boolean,text,boolean) to service_role;

-- ── 1) Extraordinarias pactadas con la solicitud ──
alter table public.solicitudes add column if not exists primera_cuota date;
comment on column public.solicitudes.primera_cuota is
  'Fecha de la primera cuota indicada al crear la solicitud; ubica las extraordinarias pactadas entre las cuotas.';

create table if not exists public.solicitudes_extraordinarias (
  id bigint generated always as identity primary key,
  solicitud int not null,
  fecha date not null,
  valor numeric(14, 2) not null check (valor > 0),
  unique (solicitud, fecha)
);
comment on table public.solicitudes_extraordinarias is
  'Cuotas extraordinarias pactadas en la solicitud (pago adicional a capital en una fecha exacta).';

-- Llave foránea a la solicitud (si la tabla heredada no tiene llave única en consecutivo, se omite con aviso).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'solicitudes_extraordinarias_solicitud_fkey') then
    alter table public.solicitudes_extraordinarias add constraint solicitudes_extraordinarias_solicitud_fkey
      foreign key (solicitud) references public.solicitudes (consecutivo) on delete cascade;
  end if;
exception when others then
  raise notice 'Sin llave foránea a solicitudes (%): se valida al guardar.', sqlerrm;
end $$;

alter table public.solicitudes_extraordinarias enable row level security;
revoke all on public.solicitudes_extraordinarias from anon, authenticated, public;
grant select, insert, update, delete on public.solicitudes_extraordinarias to service_role;

drop function if exists public.crear_solicitud(int,text,text,numeric,int,numeric,numeric,numeric,numeric,int,text,int,jsonb,text);
create or replace function public.crear_solicitud(
  p_linea int, p_tipo_cliente text, p_id_cliente text, p_monto numeric, p_plazo int,
  p_valor_pagare numeric, p_valor_cuota numeric, p_valor_corretaje numeric, p_valor_fianza numeric,
  p_banco int, p_cuenta text, p_tipo_cuenta int, p_tabla jsonb, p_usuario text,
  p_primera_cuota date default null, p_extraordinarias jsonb default '[]'::jsonb
) returns int language plpgsql security definer set search_path = public as $$
declare l record; cl record; v_consec int; f jsonb; v_n int;
begin
  select * into l from lineas_creditos where id = p_linea;
  if not found then raise exception 'La línea de crédito no es válida'; end if;

  select * into cl from clientes where tipo = p_tipo_cliente and id = p_id_cliente;
  if not found then raise exception 'La identificación no se encuentra en la base de datos'; end if;

  if exists (select 1 from solicitudes where estado = 0 and tipo_cliente = p_tipo_cliente and id_cliente = p_id_cliente) then
    raise exception 'Ya existe una solicitud activa para esta identificación';
  end if;

  v_n := jsonb_array_length(coalesce(p_extraordinarias, '[]'::jsonb));
  if v_n > 0 and p_primera_cuota is null then
    raise exception 'Indique la fecha de la primera cuota para guardar las cuotas extraordinarias';
  end if;

  insert into solicitudes (
    linea_credito, tipo_cliente, id_cliente, tipo_pagaduria, id_pagaduria, monto_solicitado, tiempo_meses,
    interes, corretaje, fianza, seguro, fecha_solicitud, estado, fecha_revision, ingreso_promedio,
    banco, cuenta, tipo_cuenta, valor_corretaje, valor_fianza, valor_pagare, valor_cuota,
    periodicidad, directo, cobro_seguro, primera_cuota
  ) values (
    p_linea, p_tipo_cliente, p_id_cliente, cl.tipo_pagaduria, cl.id_pagaduria, p_monto, p_plazo,
    l.interes, l.corretaje, l.fianza, l.seguro, current_date, 0, current_date, cl.ingreso_promedio,
    coalesce(p_banco, 0), coalesce(p_cuenta, ''), coalesce(p_tipo_cuenta, 0), p_valor_corretaje, p_valor_fianza,
    p_valor_pagare, p_valor_cuota, l.periodicidad, l.directo, l.cobro_seguro,
    case when v_n > 0 then p_primera_cuota end
  ) returning consecutivo into v_consec;

  for f in select * from jsonb_array_elements(p_tabla) loop
    insert into tablas_amortizacion (solicitud, periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro)
    values (v_consec, (f->>'periodo')::int, (f->>'interes')::numeric, (f->>'intereses')::numeric,
            (f->>'capital')::numeric, (f->>'cuota')::numeric, (f->>'saldo')::numeric, (f->>'seguro')::numeric);
  end loop;

  -- El motor ya validó fechas y valores (src/lib/finanzas/extraordinarias.ts); aquí solo se persisten.
  for f in select * from jsonb_array_elements(coalesce(p_extraordinarias, '[]'::jsonb)) loop
    insert into solicitudes_extraordinarias (solicitud, fecha, valor)
    values (v_consec, (f->>'fecha')::date, round((f->>'valor')::numeric, 2));
  end loop;

  insert into log (usuario, modulo, accion, extra, fecha)
  values (p_usuario, 'Solicitudes',
          'Insertar solicitud: ' || v_consec || case when v_n > 0 then ' (con ' || v_n || ' cuota(s) extraordinaria(s) pactada(s))' else '' end,
          v_consec::text, now() at time zone 'utc');
  return v_consec;
end $$;

revoke all on function public.crear_solicitud(int,text,text,numeric,int,numeric,numeric,numeric,numeric,int,text,int,jsonb,text,date,jsonb) from public, anon, authenticated;
grant execute on function public.crear_solicitud(int,text,text,numeric,int,numeric,numeric,numeric,numeric,int,text,int,jsonb,text,date,jsonb) to service_role;

-- ── 2) Vistas con número de cuota real y abonos ──

-- v_creditos: definición de 0071 + abonos_extraordinarios al final.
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
  coalesce(pg.dias_gracia_mora, public.dias_gracia_mora(s.periodicidad)) as dias_gracia_mora,
  public.abonos_extraordinarios(c.consecutivo) as abonos_extraordinarios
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

-- v_pagos (definición de 0060) + extraordinario y numero_cuota al final.
create or replace view public.v_pagos as
select
  p.id, p.credito, p.periodo, p.fecha, p.amortizacion_cuota, p.intereses, p.capital, p.seguro, p.saldo, p.interes,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, pg.nombre as pagaduria, s.periodicidad,
  s.tipo_pagaduria, s.id_pagaduria,
  p.extraordinario, public.numero_cuota(p.credito, p.periodo, p.extraordinario) as numero_cuota
from public.pagos p
join public.creditos c on c.consecutivo = p.credito
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria;

revoke all on public.v_pagos from anon, authenticated, public;
grant select on public.v_pagos to service_role;

-- v_reporte_pagos (definición de 0022) + extraordinario y numero_cuota al final.
create or replace view public.v_reporte_pagos as
select
  p.id, p.credito, p.periodo, p.fecha, p.interes, p.intereses, p.capital, p.seguro, p.amortizacion_cuota, p.saldo,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente, s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria,
  p.extraordinario, public.numero_cuota(p.credito, p.periodo, p.extraordinario) as numero_cuota
from public.pagos p
join public.creditos c on c.consecutivo = p.credito
join public.solicitudes s on s.consecutivo = c.solicitud
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria;

revoke all on public.v_reporte_pagos from anon, authenticated, public;
grant select on public.v_reporte_pagos to service_role;

-- v_reporte_creditos (definición de 0021) + abonos_extraordinarios al final.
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
  r.tipo_seguro, r.id_seguro, r.tercero_seguro,
  public.abonos_extraordinarios(c.consecutivo) as abonos_extraordinarios
from public.creditos c
join public.v_reporte_solicitudes r on r.consecutivo = c.solicitud;

revoke all on public.v_reporte_creditos from anon, authenticated, public;
grant select on public.v_reporte_creditos to service_role;

-- Informes: créditos activos (definición de 0071) + abonos al final.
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
           up.saldo as saldo_actual, up.fecha as fecha_ultimo_pago, up.periodo as ultimo_periodo,
           abonos_extraordinarios(c.consecutivo) as abonos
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

notify pgrst, 'reload schema';
