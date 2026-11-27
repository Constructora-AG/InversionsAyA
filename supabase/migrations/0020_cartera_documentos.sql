-- AYA Inversiones · 0020 · Cartera: eliminar pago, recalcular crédito y modificar solicitud.
-- El cálculo se hace en TypeScript (src/lib/finanzas); aquí solo se persiste en una transacción.

-- ───────────── Eliminar el ÚLTIMO pago de un crédito (PagosModelo::eliminar) ─────────────
create or replace function public.eliminar_pago(p_credito int, p_id int, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare v_periodo int; v_max int; v_estado int; v_tipo text; v_cli text;
begin
  perform 1 from creditos where consecutivo = p_credito for update;
  select periodo into v_periodo from pagos where id = p_id and credito = p_credito;
  if not found then raise exception 'El pago no existe o no pertenece a este crédito.'; end if;
  if v_periodo = 0 then raise exception 'No se puede eliminar el registro del desembolso.'; end if;
  select max(periodo) into v_max from pagos where credito = p_credito;
  if v_periodo <> v_max then raise exception 'Solo se puede eliminar el último pago registrado del crédito.'; end if;

  delete from pagos where id = p_id and credito = p_credito;
  select coalesce(max(periodo), 0) into v_max from pagos where credito = p_credito;
  update creditos set ultima_cuota = v_max + 1 where consecutivo = p_credito;

  select c.estado, s.tipo_cliente, s.id_cliente into v_estado, v_tipo, v_cli
  from creditos c join solicitudes s on s.consecutivo = c.solicitud where c.consecutivo = p_credito;
  if v_estado = 5 then
    update creditos set estado = 2 where consecutivo = p_credito;
    update clientes set con_credito = 1 where tipo = v_tipo and id = v_cli;
  end if;
  perform actualizar_moroso(v_tipo, v_cli);
  perform _log(p_usuario, 'Pagos', 'Se ha eliminado el pago #' || p_id || ' en el crédito con consecutivo: ' || p_credito, p_id::text);
end $$;

-- ───────────── Recalcular crédito (CreditosModelo::recalcularCredito) ─────────────
-- p_tabla: [{periodo, interes, intereses, capital, cuota, saldo, seguro}] sin el período 0
-- p_pagos: [{id, interes, intereses, capital, seguro, saldo}]
-- p_sol:   {interes, seguro, cobro_seguro, tiempo_meses, corretaje, fianza, valor_cuota, valor_corretaje, valor_fianza, valor_pagare}
create or replace function public.recalcular_credito(
  p_credito int, p_ultimo_periodo int, p_pagare numeric, p_tabla jsonb, p_pagos jsonb, p_sol jsonb, p_usuario text
) returns void language plpgsql security definer set search_path = public as $$
declare v_estado int; v_sol int; v_max int; f jsonb;
begin
  select estado, solicitud into v_estado, v_sol from creditos where consecutivo = p_credito for update;
  if not found then raise exception 'Crédito no encontrado'; end if;
  if v_estado < 2 then raise exception 'El crédito no ha sido desembolsado'; end if;
  select coalesce(max(periodo), 0) into v_max from pagos where credito = p_credito;
  if v_max <> p_ultimo_periodo then
    raise exception 'Se registró otro pago en este crédito mientras tanto. Recargue e intente de nuevo.';
  end if;

  delete from tablas_amortizacion where credito = p_credito;
  insert into tablas_amortizacion (solicitud, credito, periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro)
  values (v_sol, p_credito, 0, 0, 0, 0, 0, round(p_pagare, 2), 0);
  for f in select * from jsonb_array_elements(p_tabla) loop
    insert into tablas_amortizacion (solicitud, credito, periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro)
    values (v_sol, p_credito, (f->>'periodo')::int, (f->>'interes')::numeric, (f->>'intereses')::numeric,
            (f->>'capital')::numeric, (f->>'cuota')::numeric, (f->>'saldo')::numeric, (f->>'seguro')::numeric);
  end loop;

  for f in select * from jsonb_array_elements(p_pagos) loop
    update pagos set interes = (f->>'interes')::numeric, intereses = (f->>'intereses')::numeric,
                     capital = (f->>'capital')::numeric, seguro = (f->>'seguro')::numeric, saldo = (f->>'saldo')::numeric
    where id = (f->>'id')::int and credito = p_credito;
  end loop;
  update pagos set saldo = round(p_pagare, 2) where credito = p_credito and periodo = 0;

  update solicitudes set
    interes = (p_sol->>'interes')::numeric, seguro = (p_sol->>'seguro')::numeric,
    cobro_seguro = (p_sol->>'cobro_seguro')::int, tiempo_meses = (p_sol->>'tiempo_meses')::int,
    corretaje = (p_sol->>'corretaje')::numeric, fianza = (p_sol->>'fianza')::numeric,
    valor_cuota = (p_sol->>'valor_cuota')::numeric, valor_corretaje = (p_sol->>'valor_corretaje')::numeric,
    valor_fianza = (p_sol->>'valor_fianza')::numeric, valor_pagare = (p_sol->>'valor_pagare')::numeric
  where consecutivo = v_sol;

  perform _log(p_usuario, 'Créditos', 'Recalculado el crédito con consecutivo: ' || p_credito ||
    ' (tasa ' || (p_sol->>'interes') || '%, ' || (p_sol->>'tiempo_meses') || ' cuotas, nueva cuota ' || (p_sol->>'valor_cuota') || ')', p_credito::text);
end $$;

-- ───────────── Modificar solicitud pendiente / en proceso y decidir (SolicitudesModelo::modificar) ─────────────
-- p_datos: {interes, seguro, tiempo_meses, monto_solicitado, valor_cuota, valor_corretaje, valor_fianza, valor_pagare,
--           banco, cuenta, tipo_cuenta, tipo_corretaje, id_corretaje, tipo_fianza, id_fianza, tipo_seguro, id_seguro}
-- p_tabla: plan completo incluido el período 0. Devuelve el crédito creado si se aprueba.
create or replace function public.modificar_solicitud(p_solicitud int, p_estado int, p_datos jsonb, p_tabla jsonb, p_usuario text)
returns int language plpgsql security definer set search_path = public as $$
declare v_estado int; f jsonb;
begin
  if p_estado not in (1, 2, 3) then raise exception 'Estado no válido'; end if;
  select estado into v_estado from solicitudes where consecutivo = p_solicitud for update;
  if not found then raise exception 'La solicitud no existe'; end if;
  if v_estado in (1, 2, 4) then
    raise exception 'No se puede modificar una solicitud que ya ha sido aprobada, rechazada o anulada';
  end if;

  delete from tablas_amortizacion where solicitud = p_solicitud;
  for f in select * from jsonb_array_elements(p_tabla) loop
    insert into tablas_amortizacion (solicitud, periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro)
    values (p_solicitud, (f->>'periodo')::int, (f->>'interes')::numeric, (f->>'intereses')::numeric,
            (f->>'capital')::numeric, (f->>'cuota')::numeric, (f->>'saldo')::numeric, (f->>'seguro')::numeric);
  end loop;

  update solicitudes set
    seguro = (p_datos->>'seguro')::numeric, valor_cuota = (p_datos->>'valor_cuota')::numeric,
    valor_corretaje = (p_datos->>'valor_corretaje')::numeric, valor_fianza = (p_datos->>'valor_fianza')::numeric,
    valor_pagare = (p_datos->>'valor_pagare')::numeric, interes = (p_datos->>'interes')::numeric,
    tiempo_meses = (p_datos->>'tiempo_meses')::int, monto_solicitado = (p_datos->>'monto_solicitado')::numeric,
    tipo_corretaje = p_datos->>'tipo_corretaje', id_corretaje = p_datos->>'id_corretaje',
    tipo_fianza = p_datos->>'tipo_fianza', id_fianza = p_datos->>'id_fianza',
    tipo_seguro = p_datos->>'tipo_seguro', id_seguro = p_datos->>'id_seguro',
    banco = coalesce((p_datos->>'banco')::int, 0), cuenta = coalesce(p_datos->>'cuenta', ''),
    tipo_cuenta = coalesce((p_datos->>'tipo_cuenta')::int, 0)
  where consecutivo = p_solicitud;

  -- decidir_solicitud cambia el estado, registra la bitácora y, si se aprueba, crea el crédito.
  return decidir_solicitud(p_solicitud, p_estado, p_usuario);
end $$;

do $$ declare fn text; begin
  foreach fn in array array[
    'eliminar_pago(int,int,text)',
    'recalcular_credito(int,int,numeric,jsonb,jsonb,jsonb,text)',
    'modificar_solicitud(int,int,jsonb,jsonb,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
