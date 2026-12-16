-- AYA Inversiones · 0079 · Terceros: no sobrescribir los datos de otra persona
-- Parte de guardar_tercero (0010). Misma firma: no depende del orden de despliegue con la aplicación.
--
-- La tabla terceros guarda el nombre y el contacto de clientes, corredores, afianzadoras y aseguradoras.
--  - Al crear: si la persona ya existe se conservan sus datos y solo se completan los vacíos.
--  - Al modificar: la persona debe existir en ese rol; si no, no se toca nada.
--  - La bitácora guarda los datos anteriores, para poder deshacer un cambio equivocado.
-- El permiso para registrar o modificar a alguien que también es cliente lo revisa la aplicación.

create or replace function public.guardar_tercero(
  p_rol text, p_nuevo boolean, p_tipo text, p_id text, p_nombre text, p_direccion text, p_telefono text,
  p_email text, p_activo int, p_usuario text
) returns void language plpgsql security definer set search_path = public as $$
declare v_tabla text; v_existe boolean; v_antes text;
begin
  if p_rol not in ('corretaje', 'fianza', 'seguro') then raise exception 'Tipo de tercero no válido'; end if;
  if coalesce(trim(p_id), '') = '' then raise exception 'La identificación es obligatoria'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  v_tabla := 'terceros_' || p_rol;

  execute format('select exists (select 1 from %I where tipo = $1 and id = $2)', v_tabla) into v_existe using p_tipo, p_id;
  if p_nuevo and v_existe then raise exception 'El tercero con esta identificación ya ha sido registrado anteriormente'; end if;
  if not p_nuevo and not v_existe then raise exception 'El tercero no existe'; end if;

  select concat_ws(' | ', nombre, direccion, telefono, email) into v_antes
  from terceros where tipo = p_tipo and id = p_id for update;

  if p_nuevo then
    insert into terceros (tipo, id, nombre, direccion, telefono, email)
    values (p_tipo, p_id, trim(p_nombre), coalesce(p_direccion, ''), coalesce(nullif(p_telefono, ''), '0'), coalesce(p_email, ''))
    on conflict (tipo, id) do update
      set nombre    = coalesce(nullif(trim(terceros.nombre), ''), excluded.nombre),
          direccion = coalesce(nullif(trim(terceros.direccion), ''), excluded.direccion),
          telefono  = coalesce(nullif(nullif(trim(terceros.telefono), ''), '0'), excluded.telefono),
          email     = coalesce(nullif(trim(terceros.email), ''), excluded.email);
    execute format('insert into %I (tipo, id, activo) values ($1, $2, $3)', v_tabla) using p_tipo, p_id, coalesce(p_activo, 1);
    perform _log(p_usuario, 'Terceros', left('Insertar tercero de ' || p_rol || ' ' || p_id || ' - ' || trim(p_nombre)
                 || case when v_antes is null then '' else '. Ya existía: ' || v_antes end, 500), p_id);
  else
    update terceros
    set nombre = trim(p_nombre), direccion = coalesce(p_direccion, ''), telefono = coalesce(nullif(p_telefono, ''), '0'), email = coalesce(p_email, '')
    where tipo = p_tipo and id = p_id;
    execute format('update %I set activo = $3 where tipo = $1 and id = $2', v_tabla) using p_tipo, p_id, coalesce(p_activo, 1);
    perform _log(p_usuario, 'Terceros', left('Modificar tercero de ' || p_rol || ' ' || p_id || ' - ' || trim(p_nombre) || '. Antes: ' || coalesce(v_antes, ''), 500), p_id);
  end if;
end $$;

revoke all on function public.guardar_tercero(text, boolean, text, text, text, text, text, text, int, text) from public, anon, authenticated;
grant execute on function public.guardar_tercero(text, boolean, text, text, text, text, text, text, int, text) to service_role;

notify pgrst, 'reload schema';
