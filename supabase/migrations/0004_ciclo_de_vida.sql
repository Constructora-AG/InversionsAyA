-- AYA Inversiones · 0004 · Ciclo de vida: aprobar / rechazar / anular solicitud,
-- documentos recibidos y desembolso del crédito. Todo atómico y con bitácora.
-- Réplica de SolicitudesModelo::modificar()/anular() y CreditosModelo::modificar().

create or replace function public._hoy_bogota() returns date language sql stable as $$
  select (now() at time zone 'America/Bogota')::date
$$;

create or replace function public._log(p_usuario text, p_modulo text, p_accion text, p_extra text) returns void
language sql security definer set search_path = public as $$
  insert into log (usuario, modulo, accion, extra, fecha) values (p_usuario, p_modulo, p_accion, coalesce(p_extra, ''), now() at time zone 'utc');
$$;

-- Cambiar estado de una solicitud pendiente/en proceso: 1 aprobar, 2 rechazar, 3 en proceso.
create or replace function public.decidir_solicitud(p_solicitud int, p_estado int, p_usuario text)
returns int language plpgsql security definer set search_path = public as $$
declare s record; v_credito int;
begin
  if p_estado not in (1, 2, 3) then raise exception 'Estado no válido'; end if;
  select * into s from solicitudes where consecutivo = p_solicitud for update;
  if not found then raise exception 'La solicitud no existe'; end if;
  if s.estado in (1, 2, 4) then
    raise exception 'No se puede modificar una solicitud que ya ha sido aprobada, rechazada o anulada';
  end if;

  update solicitudes set estado = p_estado, fecha_revision = _hoy_bogota() where consecutivo = p_solicitud;
  perform _log(p_usuario, 'Solicitudes',
    'Modificar solicitud: ' || p_solicitud || ' con estado: ' ||
    case p_estado when 1 then 'Aprobado' when 2 then 'Rechazado' else 'En proceso' end, p_solicitud::text);

  if p_estado = 1 then
    insert into creditos (solicitud, fecha, fecha_desembolso, estado)
    values (p_solicitud, _hoy_bogota(), _hoy_bogota(), 0)
    returning consecutivo into v_credito;
    update tablas_amortizacion set credito = v_credito where solicitud = p_solicitud;
    update clientes set con_credito = 1 where tipo = s.tipo_cliente and id = s.id_cliente;
    perform _log(p_usuario, 'Créditos', 'Insertar crédito: ' || v_credito, v_credito::text);
    return v_credito;
  end if;
  return null;
end $$;

create or replace function public.anular_solicitud(p_solicitud int, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare s record; v_credito int; v_estado_credito int;
begin
  select * into s from solicitudes where consecutivo = p_solicitud for update;
  if not found then raise exception 'La solicitud no existe'; end if;
  if s.estado = 2 then raise exception 'No se puede anular esta solicitud porque ha sido rechazada'; end if;
  if s.estado = 4 then raise exception 'La solicitud ya está anulada'; end if;

  select consecutivo, estado into v_credito, v_estado_credito from creditos where solicitud = p_solicitud for update;
  if v_credito is not null and v_estado_credito >= 2 then
    raise exception 'No se puede anular esta solicitud porque el crédito ya fue desembolsado';
  end if;

  update solicitudes set estado = 4, fecha_revision = _hoy_bogota() where consecutivo = p_solicitud;
  perform _log(p_usuario, 'Solicitudes', 'Anulada la solicitud: ' || p_solicitud, p_solicitud::text);
  if v_credito is not null then
    update creditos set estado = 6 where consecutivo = v_credito;
    perform _log(p_usuario, 'Créditos', 'Anulado el crédito: ' || v_credito, v_credito::text);
  end if;
  update clientes set con_credito = 0 where tipo = s.tipo_cliente and id = s.id_cliente;
end $$;

create or replace function public.documentos_recibidos(p_credito int, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare v_estado int;
begin
  select estado into v_estado from creditos where consecutivo = p_credito for update;
  if not found then raise exception 'El crédito no existe'; end if;
  if v_estado >= 1 then raise exception 'Los documentos de este crédito ya fueron recibidos'; end if;
  update creditos set estado = 1 where consecutivo = p_credito;
  perform _log(p_usuario, 'Créditos', 'Se ha modificado el crédito con consecutivo: ' || p_credito || ' al estado: Documentos Recibidos', p_credito::text);
end $$;

-- Saldo inicial = saldo del período 0 del plan (valor del pagaré de apertura).
create or replace function public.desembolsar_credito(p_credito int, p_fecha date, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare c record; v_saldo numeric;
begin
  select cr.*, s.tipo_cliente, s.id_cliente into c
  from creditos cr join solicitudes s on s.consecutivo = cr.solicitud
  where cr.consecutivo = p_credito for update of cr;
  if not found then raise exception 'El crédito no existe'; end if;
  if c.estado >= 2 then raise exception 'Este crédito ya fue desembolsado'; end if;
  if c.estado < 1 then raise exception 'Primero marque los documentos como recibidos'; end if;
  if p_fecha > _hoy_bogota() then raise exception 'La fecha de desembolso no puede ser posterior a hoy'; end if;
  if exists (select 1 from pagos where credito = p_credito) then raise exception 'El crédito ya tiene pagos registrados'; end if;

  select saldo into v_saldo from tablas_amortizacion where solicitud = c.solicitud and periodo = 0;
  if v_saldo is null then raise exception 'La solicitud no tiene plan de pagos'; end if;

  update creditos set estado = 2, fecha_desembolso = p_fecha where consecutivo = p_credito;
  insert into pagos (credito, fecha, interes, periodo, intereses, amortizacion_cuota, saldo, capital, seguro)
  values (p_credito, p_fecha, 0, 0, 0, 0, v_saldo, 0, 0);
  perform _log(p_usuario, 'Créditos', 'Se ha modificado el crédito con consecutivo: ' || p_credito || ' al estado: Desembolsado', p_credito::text);
  perform actualizar_moroso(c.tipo_cliente, c.id_cliente);
end $$;

do $$ declare fn text; begin
  foreach fn in array array[
    '_hoy_bogota()', '_log(text,text,text,text)',
    'decidir_solicitud(int,int,text)', 'anular_solicitud(int,text)',
    'documentos_recibidos(int,text)', 'desembolsar_credito(int,date,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
