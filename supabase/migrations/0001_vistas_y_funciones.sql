-- AYA Inversiones · 0001
-- Vistas de lectura y funciones transaccionales para el panel nuevo.
-- Convención: fechas-hora en UTC (timestamp sin zona), igual que el sistema PHP.
-- Toda escritura que toca varias tablas pasa por una función (una transacción).

-- ───────────────────────── Vista: créditos con su estado actual ─────────────────────────
create or replace view public.v_creditos as
select
  c.consecutivo, c.solicitud, c.estado, c.fecha, c.fecha_desembolso, c.ultima_cuota,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente,
  s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria,
  s.linea_credito, l.nombre as linea,
  s.monto_solicitado, s.valor_pagare, s.valor_cuota, s.tiempo_meses, s.periodicidad, s.directo,
  s.interes, s.cobro_seguro, s.seguro,
  up.saldo, up.fecha as fecha_ultimo_pago, up.periodo as periodo_ultimo_pago,
  cl.moroso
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

-- ───────────────────────── Vista: solicitudes con nombres ─────────────────────────
create or replace view public.v_solicitudes as
select
  s.consecutivo, s.estado, s.fecha_solicitud, s.fecha_revision,
  s.tipo_cliente, s.id_cliente, t.nombre as cliente,
  s.tipo_pagaduria, s.id_pagaduria, pg.nombre as pagaduria,
  s.linea_credito, l.nombre as linea,
  s.monto_solicitado, s.valor_pagare, s.valor_cuota, s.tiempo_meses, s.periodicidad, s.interes,
  c.consecutivo as credito
from public.solicitudes s
join public.terceros t on t.tipo = s.tipo_cliente and t.id = s.id_cliente
join public.pagadurias pg on pg.tipo = s.tipo_pagaduria and pg.id = s.id_pagaduria
join public.lineas_creditos l on l.id = s.linea_credito
left join public.creditos c on c.solicitud = s.consecutivo;

-- ───────────────────────── Vista: clientes con nombres ─────────────────────────
create or replace view public.v_clientes as
select
  cl.tipo, cl.id, t.nombre, t.telefono, t.email, t.direccion,
  cl.tipo_pagaduria, cl.id_pagaduria, pg.nombre as pagaduria,
  cl.cargo, cl.ingreso_promedio, cl.fecha_ingreso, cl.retirado, cl.moroso, cl.con_credito
from public.clientes cl
join public.terceros t on t.tipo = cl.tipo and t.id = cl.id
join public.pagadurias pg on pg.tipo = cl.tipo_pagaduria and pg.id = cl.id_pagaduria;

-- ───────────────────────── Mora (réplica de actualizarMoroso) ─────────────────────────
-- En mora si algún crédito activo (2,3,4) con saldo > 0 lleva más de 15 días
-- (quincenal) o 30 días (mensual) sin pago.
create or replace function public.actualizar_moroso(p_tipo text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_mora boolean;
begin
  select coalesce(bool_or(
           up.saldo > 0 and up.fecha is not null
           and (current_date - up.fecha) > case when s.periodicidad = 0 then 15 else 30 end
         ), false)
    into v_mora
  from creditos c
  join solicitudes s on s.consecutivo = c.solicitud
  left join lateral (select p.saldo, p.fecha from pagos p where p.credito = c.consecutivo order by p.periodo desc limit 1) up on true
  where s.tipo_cliente = p_tipo and s.id_cliente = p_id and c.estado in (2, 3, 4);

  update clientes set moroso = case when v_mora then 1 else 0 end where tipo = p_tipo and id = p_id;
end $$;

create or replace function public.actualizar_todos_los_morosos()
returns table(procesados int, en_mora int) language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select distinct s.tipo_cliente, s.id_cliente from creditos c
           join solicitudes s on s.consecutivo = c.solicitud where c.estado in (2, 3, 4) loop
    perform actualizar_moroso(r.tipo_cliente, r.id_cliente);
    n := n + 1;
  end loop;
  return query select n, (select count(*)::int from clientes where moroso = 1);
end $$;

-- ───────────────────────── Registrar pago (atómico) ─────────────────────────
-- El cálculo lo hace el motor (src/lib/finanzas/motor.ts → registrarPago).
-- Aquí solo se persiste, verificando que nadie registró otro pago entre medio.
create or replace function public.registrar_pago(
  p_credito int, p_periodo_anterior int, p_fecha date, p_interes numeric, p_periodo int,
  p_intereses numeric, p_valor numeric, p_saldo numeric, p_capital numeric, p_seguro numeric,
  p_terminado boolean, p_usuario text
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

  insert into pagos (credito, fecha, interes, periodo, intereses, amortizacion_cuota, saldo, capital, seguro)
  values (p_credito, p_fecha, p_interes, p_periodo, p_intereses, p_valor, p_saldo, p_capital, p_seguro)
  returning id into v_id;

  if p_terminado then
    update creditos set estado = 5 where consecutivo = p_credito;
    update clientes set con_credito = 0 where tipo = v_tipo and id = v_cli;
  end if;

  perform actualizar_moroso(v_tipo, v_cli);

  insert into log (usuario, modulo, accion, extra, fecha)
  values (p_usuario, 'Pagos', 'Se ha insertado el pago #' || v_id || ' en el crédito con consecutivo: ' || p_credito,
          v_id::text, now() at time zone 'utc');
  return v_id;
end $$;

-- ───────────────────────── Crear solicitud (atómico) ─────────────────────────
-- p_tabla: [{periodo, interes, intereses, capital, cuota, saldo, seguro}, ...]
create or replace function public.crear_solicitud(
  p_linea int, p_tipo_cliente text, p_id_cliente text, p_monto numeric, p_plazo int,
  p_valor_pagare numeric, p_valor_cuota numeric, p_valor_corretaje numeric, p_valor_fianza numeric,
  p_banco int, p_cuenta text, p_tipo_cuenta int, p_tabla jsonb, p_usuario text
) returns int language plpgsql security definer set search_path = public as $$
declare l record; cl record; v_consec int; f jsonb;
begin
  select * into l from lineas_creditos where id = p_linea;
  if not found then raise exception 'La línea de crédito no es válida'; end if;

  select * into cl from clientes where tipo = p_tipo_cliente and id = p_id_cliente;
  if not found then raise exception 'La identificación no se encuentra en la base de datos'; end if;

  if exists (select 1 from solicitudes where estado = 0 and tipo_cliente = p_tipo_cliente and id_cliente = p_id_cliente) then
    raise exception 'Ya existe una solicitud activa para esta identificación';
  end if;

  insert into solicitudes (
    linea_credito, tipo_cliente, id_cliente, tipo_pagaduria, id_pagaduria, monto_solicitado, tiempo_meses,
    interes, corretaje, fianza, seguro, fecha_solicitud, estado, fecha_revision, ingreso_promedio,
    banco, cuenta, tipo_cuenta, valor_corretaje, valor_fianza, valor_pagare, valor_cuota,
    periodicidad, directo, cobro_seguro
  ) values (
    p_linea, p_tipo_cliente, p_id_cliente, cl.tipo_pagaduria, cl.id_pagaduria, p_monto, p_plazo,
    l.interes, l.corretaje, l.fianza, l.seguro, current_date, 0, current_date, cl.ingreso_promedio,
    coalesce(p_banco, 0), coalesce(p_cuenta, ''), coalesce(p_tipo_cuenta, 0), p_valor_corretaje, p_valor_fianza,
    p_valor_pagare, p_valor_cuota, l.periodicidad, l.directo, l.cobro_seguro
  ) returning consecutivo into v_consec;

  for f in select * from jsonb_array_elements(p_tabla) loop
    insert into tablas_amortizacion (solicitud, periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro)
    values (v_consec, (f->>'periodo')::int, (f->>'interes')::numeric, (f->>'intereses')::numeric,
            (f->>'capital')::numeric, (f->>'cuota')::numeric, (f->>'saldo')::numeric, (f->>'seguro')::numeric);
  end loop;

  insert into log (usuario, modulo, accion, extra, fecha)
  values (p_usuario, 'Solicitudes', 'Insertar solicitud: ' || v_consec, v_consec::text, now() at time zone 'utc');
  return v_consec;
end $$;

-- ───────────────────────── Bitácora genérica ─────────────────────────
create or replace function public.guardar_log(p_usuario text, p_modulo text, p_accion text, p_extra text)
returns void language sql security definer set search_path = public as $$
  insert into log (usuario, modulo, accion, extra, fecha) values (p_usuario, p_modulo, p_accion, coalesce(p_extra, ''), now() at time zone 'utc');
$$;

-- ───────────────────────── Permisos: solo el servidor (service_role) ─────────────────────────
revoke all on public.v_creditos, public.v_solicitudes, public.v_clientes from anon, authenticated, public;
grant select on public.v_creditos, public.v_solicitudes, public.v_clientes to service_role;

do $$ declare fn text; begin
  foreach fn in array array[
    'actualizar_moroso(text,text)', 'actualizar_todos_los_morosos()',
    'registrar_pago(int,int,date,numeric,int,numeric,numeric,numeric,numeric,numeric,boolean,text)',
    'crear_solicitud(int,text,text,numeric,int,numeric,numeric,numeric,numeric,int,text,int,jsonb,text)',
    'guardar_log(text,text,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
