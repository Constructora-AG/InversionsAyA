-- AYA Inversiones · 0010 · Maestros: clientes, pagadurías, líneas de crédito y terceros.
-- Réplica de ClientesModelo, PagaduriasModelo, LineasCreditosModelo y Terceros{Corretaje,Fianza,Seguro}Modelo.
-- Mensajes y textos de bitácora iguales al original. Todo atómico.

-- ───────────────────────── Clientes ─────────────────────────
-- Upsert del tercero + alta/modificación del cliente.
create or replace function public.guardar_cliente(
  p_nuevo boolean, p_tipo text, p_id text, p_nombre text, p_direccion text, p_telefono text, p_email text,
  p_tipo_pagaduria text, p_id_pagaduria text, p_cargo text, p_ingreso numeric, p_fecha_ingreso date,
  p_retirado int, p_usuario text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_id), '') = '' then raise exception 'La identificación es obligatoria'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  if not exists (select 1 from pagadurias where tipo = p_tipo_pagaduria and id = p_id_pagaduria) then
    raise exception 'Seleccione una pagaduría válida';
  end if;

  if p_nuevo then
    if exists (select 1 from clientes where tipo = p_tipo and id = p_id) then
      raise exception 'El cliente con esta identificación ya ha sido registrado anteriormente';
    end if;
  elsif not exists (select 1 from clientes where tipo = p_tipo and id = p_id) then
    raise exception 'El cliente no existe';
  end if;

  insert into terceros (tipo, id, nombre, direccion, telefono, email)
  values (p_tipo, p_id, trim(p_nombre), coalesce(p_direccion, ''), coalesce(nullif(p_telefono, ''), '0'), coalesce(p_email, ''))
  on conflict (tipo, id) do update
    set nombre = excluded.nombre, direccion = excluded.direccion, telefono = excluded.telefono, email = excluded.email;

  if p_nuevo then
    insert into clientes (tipo, id, tipo_pagaduria, id_pagaduria, cargo, ingreso_promedio, fecha_ingreso, retirado)
    values (p_tipo, p_id, p_tipo_pagaduria, p_id_pagaduria, coalesce(p_cargo, ''), coalesce(p_ingreso, 0), p_fecha_ingreso, coalesce(p_retirado, 0));
    perform _log(p_usuario, 'Clientes', 'Insertar cliente ' || p_id || ' - ' || trim(p_nombre), p_id);
  else
    update clientes set tipo_pagaduria = p_tipo_pagaduria, id_pagaduria = p_id_pagaduria, cargo = coalesce(p_cargo, ''),
      ingreso_promedio = coalesce(p_ingreso, 0), fecha_ingreso = p_fecha_ingreso, retirado = coalesce(p_retirado, 0)
    where tipo = p_tipo and id = p_id;
    perform _log(p_usuario, 'Clientes', 'Modificar cliente ' || p_id || ' - ' || trim(p_nombre), p_id);
  end if;
end $$;

create or replace function public.eliminar_cliente(p_tipo text, p_id text, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from solicitudes where tipo_cliente = p_tipo and id_cliente = p_id) then
    raise exception 'No puedes eliminar este cliente porque esta siendo usado por solicitud(es)';
  end if;
  delete from clientes where tipo = p_tipo and id = p_id;
  if not found then raise exception 'El cliente no existe'; end if;
  perform _log(p_usuario, 'Clientes', 'Eliminar cliente ' || p_id, p_id);
end $$;

-- Importación masiva (plantilla clientes.xlsx). Cada fila en su propio bloque: un error no
-- detiene las demás, igual que el original. p_filas: [{fila, cedula, nombre, cargo, ingreso, fecha, retirado}]
create or replace function public.importar_clientes(p_tipo_pagaduria text, p_id_pagaduria text, p_filas jsonb, p_usuario text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f jsonb; v_ok int := 0; v_errores jsonb := '[]'::jsonb; v_ced text; v_nom text;
begin
  if not exists (select 1 from pagadurias where tipo = p_tipo_pagaduria and id = p_id_pagaduria) then
    raise exception 'Seleccione una pagaduría válida';
  end if;
  for f in select * from jsonb_array_elements(p_filas) loop
    v_ced := f->>'cedula'; v_nom := f->>'nombre';
    begin
      insert into terceros (tipo, id, nombre) values ('CC', v_ced, v_nom)
      on conflict (tipo, id) do update set nombre = excluded.nombre;

      insert into clientes (tipo, id, tipo_pagaduria, id_pagaduria, cargo, ingreso_promedio, fecha_ingreso, retirado)
      values ('CC', v_ced, p_tipo_pagaduria, p_id_pagaduria, f->>'cargo', (f->>'ingreso')::numeric,
              nullif(f->>'fecha', '')::date, (f->>'retirado')::int)
      on conflict (tipo, id) do update set
        retirado = excluded.retirado, fecha_ingreso = excluded.fecha_ingreso, ingreso_promedio = excluded.ingreso_promedio,
        cargo = excluded.cargo, id_pagaduria = excluded.id_pagaduria, tipo_pagaduria = excluded.tipo_pagaduria;

      perform _log(p_usuario, 'Clientes', 'Importación: Insertar o actualizar cliente ' || v_ced || ' - ' || v_nom, v_ced);
      v_ok := v_ok + 1;
    exception when others then
      v_errores := v_errores || jsonb_build_object('fila', f->'fila', 'mensaje', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('importados', v_ok, 'errores', v_errores);
end $$;

-- ───────────────────────── Pagadurías ─────────────────────────
create or replace function public.guardar_pagaduria(
  p_nuevo boolean, p_tipo text, p_id text, p_nombre text, p_direccion text, p_telefono text, p_email text,
  p_ciudad text, p_activo int, p_lineas int[], p_usuario text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_id), '') = '' then raise exception 'La identificación es obligatoria'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  if coalesce(trim(p_email), '') <> '' and trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo electrónico no es válido';
  end if;

  if p_nuevo then
    if exists (select 1 from pagadurias where tipo = p_tipo and id = p_id) then
      raise exception 'La pagaduría con esta identificación ya ha sido registrada anteriormente';
    end if;
    insert into pagadurias (tipo, id, nombre, direccion, telefono, email, ciudad, activo)
    values (p_tipo, p_id, trim(p_nombre), coalesce(p_direccion, ''), coalesce(p_telefono, ''), coalesce(trim(p_email), ''), coalesce(p_ciudad, ''), coalesce(p_activo, 1));
  else
    update pagadurias set activo = coalesce(p_activo, 1), nombre = trim(p_nombre), direccion = coalesce(p_direccion, ''),
      telefono = coalesce(p_telefono, ''), email = coalesce(trim(p_email), ''), ciudad = coalesce(p_ciudad, '')
    where tipo = p_tipo and id = p_id;
    if not found then raise exception 'La pagaduría no existe'; end if;
    delete from pagadurias_lineas_credito where tipo_pagaduria = p_tipo and id_pagaduria = p_id;
  end if;

  insert into pagadurias_lineas_credito (tipo_pagaduria, id_pagaduria, linea_credito)
  select p_tipo, p_id, l.id from lineas_creditos l where l.id = any(coalesce(p_lineas, '{}'::int[]));

  perform _log(p_usuario, 'Pagadurias', case when p_nuevo then 'Insertar' else 'Modificar' end || ' pagaduría: ' || p_id, p_id);
end $$;

create or replace function public.eliminar_pagaduria(p_tipo text, p_id text, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from clientes where tipo_pagaduria = p_tipo and id_pagaduria = p_id) then
    raise exception 'No puedes eliminar esta pagaduría porque esta siendo usado por cliente(s)';
  end if;
  if exists (select 1 from solicitudes where tipo_pagaduria = p_tipo and id_pagaduria = p_id) then
    raise exception 'No puedes eliminar esta pagaduría porque tiene solicitudes o créditos asociados';
  end if;
  delete from pagadurias_lineas_credito where tipo_pagaduria = p_tipo and id_pagaduria = p_id;
  delete from pagadurias where tipo = p_tipo and id = p_id;
  if not found then raise exception 'La pagaduría no existe'; end if;
  perform _log(p_usuario, 'Pagadurias', 'Eliminar pagaduría: ' || p_id, p_id);
end $$;

-- ───────────────────────── Líneas de crédito ─────────────────────────
create or replace function public.guardar_linea(
  p_id int, p_nombre text, p_fianza numeric, p_corretaje numeric, p_interes numeric, p_seguro numeric,
  p_cobro_seguro int, p_minimo numeric, p_maximo numeric, p_plazo_min int, p_plazo_max int,
  p_periodicidad int, p_directo int, p_corretaje_anual int, p_usuario text
) returns int language plpgsql security definer set search_path = public as $$
declare v_id int;
begin
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Debes escribir el nombre de la línea de crédito'; end if;
  if exists (select 1 from lineas_creditos where nombre = trim(p_nombre) and id is distinct from p_id) then
    raise exception 'Ya existe una línea de crédito con ese nombre';
  end if;

  if p_id is null then
    insert into lineas_creditos (nombre, fianza, corretaje, interes, minimo_prestamo, maximo_prestamo, plazo_minimo, plazo_maximo,
                                 seguro, periodicidad, directo, cobro_seguro, corretaje_anual)
    values (trim(p_nombre), p_fianza, p_corretaje, p_interes, p_minimo, p_maximo, p_plazo_min, p_plazo_max,
            p_seguro, p_periodicidad, p_directo, p_cobro_seguro, p_corretaje_anual)
    returning id into v_id;
    perform _log(p_usuario, 'Lineas de Credito', 'Insertar linea de credito: ' || trim(p_nombre), v_id::text);
  else
    update lineas_creditos set corretaje_anual = p_corretaje_anual, cobro_seguro = p_cobro_seguro, periodicidad = p_periodicidad,
      directo = p_directo, seguro = p_seguro, nombre = trim(p_nombre), fianza = p_fianza, corretaje = p_corretaje,
      interes = p_interes, minimo_prestamo = p_minimo, maximo_prestamo = p_maximo, plazo_minimo = p_plazo_min, plazo_maximo = p_plazo_max
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'La línea de crédito no existe'; end if;
    perform _log(p_usuario, 'Lineas de Credito', 'Modificar linea de credito: ' || p_id, p_id::text);
  end if;
  return v_id;
end $$;

create or replace function public.eliminar_linea(p_id int, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_id = 1 then raise exception 'No puedes eliminar la línea de crédito por defecto'; end if;
  if exists (select 1 from solicitudes where linea_credito = p_id) then
    raise exception 'No puedes eliminar esta línea de crédito porque esta siendo usada en solicitudes';
  end if;
  -- pagadurias_lineas_credito no tiene FK: se limpian las asignaciones para no dejar huérfanos.
  delete from pagadurias_lineas_credito where linea_credito = p_id;
  delete from lineas_creditos where id = p_id;
  if not found then raise exception 'La línea de crédito no existe'; end if;
  perform _log(p_usuario, 'Lineas de Credito', 'Eliminar linea de credito: ' || p_id, p_id::text);
end $$;

-- ───────────────────────── Terceros (corretaje / fianza / seguro) ─────────────────────────
create or replace function public.guardar_tercero(
  p_rol text, p_nuevo boolean, p_tipo text, p_id text, p_nombre text, p_direccion text, p_telefono text,
  p_email text, p_activo int, p_usuario text
) returns void language plpgsql security definer set search_path = public as $$
declare v_tabla text;
begin
  if p_rol not in ('corretaje', 'fianza', 'seguro') then raise exception 'Tipo de tercero no válido'; end if;
  if coalesce(trim(p_id), '') = '' then raise exception 'La identificación es obligatoria'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  v_tabla := 'terceros_' || p_rol;

  if p_nuevo then
    execute format('select 1 from %I where tipo = $1 and id = $2', v_tabla) using p_tipo, p_id;
    if found then raise exception 'El tercero con esta identificación ya ha sido registrado anteriormente'; end if;
  end if;

  insert into terceros (tipo, id, nombre, direccion, telefono, email)
  values (p_tipo, p_id, trim(p_nombre), coalesce(p_direccion, ''), coalesce(nullif(p_telefono, ''), '0'), coalesce(p_email, ''))
  on conflict (tipo, id) do update
    set nombre = excluded.nombre, direccion = excluded.direccion, telefono = excluded.telefono, email = excluded.email;

  if p_nuevo then
    execute format('insert into %I (tipo, id, activo) values ($1, $2, $3)', v_tabla) using p_tipo, p_id, coalesce(p_activo, 1);
    perform _log(p_usuario, 'Terceros', 'Insertar tercero de ' || p_rol || ' ' || p_id || ' - ' || trim(p_nombre), p_id);
  else
    execute format('update %I set activo = $3 where tipo = $1 and id = $2', v_tabla) using p_tipo, p_id, coalesce(p_activo, 1);
    perform _log(p_usuario, 'Terceros', 'Modificar tercero de ' || p_rol || ' ' || p_id || ' - ' || trim(p_nombre), p_id);
  end if;
end $$;

create or replace function public.eliminar_tercero(p_rol text, p_tipo text, p_id text, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare v_usado boolean; v_n int;
begin
  if p_rol not in ('corretaje', 'fianza', 'seguro') then raise exception 'Tipo de tercero no válido'; end if;
  execute format('select exists (select 1 from solicitudes where %I = $1 and %I = $2)', 'tipo_' || p_rol, 'id_' || p_rol)
    into v_usado using p_tipo, p_id;
  if v_usado then raise exception 'No puedes eliminar este tercero porque esta siendo usado por solicitud(es)'; end if;
  execute format('delete from %I where tipo = $1 and id = $2', 'terceros_' || p_rol) using p_tipo, p_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'El tercero no existe'; end if;
  perform _log(p_usuario, 'Terceros', 'Eliminar tercero de ' || p_rol || ' ' || p_id, p_id);
end $$;

-- ───────────────────────── Vista: pagadurías con conteo de clientes ─────────────────────────
create or replace view public.v_pagadurias as
select p.tipo, p.id, p.nombre, p.direccion, p.telefono, p.email, p.ciudad, p.activo,
       count(c.id) filter (where c.retirado = 0) as clientes,
       count(c.id) filter (where c.retirado = 0 and c.moroso = 1) as morosos,
       count(c.id) filter (where c.retirado = 0 and c.con_credito = 1) as con_credito,
       (select count(*) from pagadurias_lineas_credito pl where pl.tipo_pagaduria = p.tipo and pl.id_pagaduria = p.id) as lineas
from public.pagadurias p
left join public.clientes c on c.tipo_pagaduria = p.tipo and c.id_pagaduria = p.id
group by p.tipo, p.id;

revoke all on public.v_pagadurias from anon, authenticated, public;
grant select on public.v_pagadurias to service_role;

do $$ declare fn text; begin
  foreach fn in array array[
    'guardar_cliente(boolean,text,text,text,text,text,text,text,text,text,numeric,date,int,text)',
    'eliminar_cliente(text,text,text)',
    'importar_clientes(text,text,jsonb,text)',
    'guardar_pagaduria(boolean,text,text,text,text,text,text,text,int,int[],text)',
    'eliminar_pagaduria(text,text,text)',
    'guardar_linea(int,text,numeric,numeric,numeric,numeric,int,numeric,numeric,int,int,int,int,int,text)',
    'eliminar_linea(int,text)',
    'guardar_tercero(text,boolean,text,text,text,text,text,text,int,text)',
    'eliminar_tercero(text,text,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
