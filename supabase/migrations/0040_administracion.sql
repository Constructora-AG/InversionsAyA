-- AYA Inversiones · 0040 · Administración: usuarios, roles, configuración, estado del sistema,
-- recuperación de contraseña y cola de respaldos manuales.
-- Réplica de UsuariosModelo / RolesModelo / Configuracion1Modelo / sistema_bloqueo.php,
-- con protecciones adicionales (no auto-eliminarse ni dejar el sistema sin administradores).

-- ¿Cuántos administradores activos quedarían? (usuario admin/superadmin o rol con bandera administrador)
create or replace function public._admins_activos(p_excluir text default null)
returns int language sql stable security definer set search_path = public as $$
  select count(distinct u.usuario)::int
  from usuarios u
  left join usuarios_roles ur on ur.usuario = u.usuario
  left join roles r on r.id = ur.rol
  where u.activo = 1
    and (p_excluir is null or u.usuario <> p_excluir)
    and (u.usuario in ('admin', 'superadmin') or r.administrador = 1)
$$;

-- ───────────── Usuarios ─────────────
create or replace function public.crear_usuario(
  p_usuario text, p_hash text, p_salt text, p_email text, p_nombre text, p_activo int, p_roles int[], p_actor text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from usuarios where usuario = p_usuario) then raise exception 'El usuario ya existe'; end if;
  insert into usuarios (usuario, password, email, activo, nombre, salt, mfa_enabled, intentos_fallidos)
  values (p_usuario, p_hash, p_email, case when p_activo = 1 then 1 else 0 end, p_nombre, p_salt, false, 0);
  insert into usuarios_roles (usuario, rol) select p_usuario, r from unnest(coalesce(p_roles, '{}')) r;
  perform _log(p_actor, 'usuarios', 'Inserción de usuario', 'Inserción del usuario: ' || p_usuario);
end $$;

create or replace function public.modificar_usuario(
  p_usuario text, p_email text, p_nombre text, p_activo int, p_roles int[], p_hash text, p_salt text, p_actor text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_usuario = 'admin' then raise exception 'No se puede modificar el usuario administrador'; end if;
  if p_usuario = 'superadmin' and p_actor <> 'superadmin' then raise exception 'Solo el superadmin puede modificar su propia cuenta'; end if;
  if not exists (select 1 from usuarios where usuario = p_usuario) then raise exception 'El usuario no existe'; end if;
  if p_usuario = p_actor and p_activo <> 1 then raise exception 'No puede desactivar su propio usuario'; end if;

  update usuarios set email = p_email, nombre = p_nombre, activo = case when p_activo = 1 then 1 else 0 end
  where usuario = p_usuario;
  if p_hash is not null and p_salt is not null then
    update usuarios set password = p_hash, salt = p_salt where usuario = p_usuario;
  end if;
  if p_usuario <> 'superadmin' then
    delete from usuarios_roles where usuario = p_usuario;
    insert into usuarios_roles (usuario, rol) select p_usuario, r from unnest(coalesce(p_roles, '{}')) r;
  end if;

  if _admins_activos() < 1 then raise exception 'El sistema debe conservar al menos un administrador activo'; end if;
  perform _log(p_actor, 'usuarios', 'Modificación de usuario', 'Modificación del usuario: ' || p_usuario);
end $$;

create or replace function public.eliminar_usuario(p_usuario text, p_actor text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_usuario in ('admin', 'superadmin') then raise exception 'No puedes eliminar este usuario'; end if;
  if p_usuario = p_actor then raise exception 'No puede eliminar su propio usuario'; end if;
  if exists (select 1 from log where usuario = p_usuario limit 1) then
    raise exception 'No puedes eliminar este usuario porque esta siendo usado en logs';
  end if;
  if _admins_activos(p_usuario) < 1 then raise exception 'El sistema debe conservar al menos un administrador activo'; end if;
  delete from usuarios_roles where usuario = p_usuario;
  delete from cambiar_contrasena where usuario = p_usuario;
  delete from tokens where usuario = p_usuario;
  delete from usuarios where usuario = p_usuario;
  if not found then raise exception 'El usuario no existe'; end if;
  perform _log(p_actor, 'usuarios', 'Eliminación de usuario', 'Eliminación del usuario: ' || p_usuario);
end $$;

-- ───────────── Roles ─────────────
create or replace function public.eliminar_rol(p_id int, p_actor text)
returns void language plpgsql security definer set search_path = public as $$
declare v_nombre text;
begin
  if p_id = 9 then raise exception 'No puedes eliminar el rol de administrador'; end if;
  if exists (select 1 from usuarios_roles where rol = p_id) then
    raise exception 'No puedes eliminar este rol porque esta siendo usado por usuarios';
  end if;
  delete from roles where id = p_id returning nombre into v_nombre;
  if v_nombre is null then raise exception 'El rol no existe'; end if;
  perform _log(p_actor, 'Roles', 'Eliminación de rol', 'Eliminación del rol: ' || v_nombre);
end $$;

-- Modificar un rol verificando que no se quede el sistema sin administradores.
create or replace function public.guardar_rol(p_id int, p_datos jsonb, p_actor text)
returns int language plpgsql security definer set search_path = public as $$
declare v_id int; v_nombre text := trim(p_datos->>'nombre'); k text;
  cols text[] := array['administrador','linea_credito_nuevo','linea_credito_edicion','linea_credito_eliminacion','linea_credito_ver',
    'pagaduria_nuevo','pagaduria_edicion','pagaduria_eliminacion','pagaduria_ver','cliente_nuevo','cliente_edicion',
    'cliente_eliminacion','cliente_ver','solicitud_nuevo','solicitud_aprobacion','solicitud_ver','solicitud_anulacion',
    'credito_desembolso','credito_documento_recibido','credito_ver','pago_ver','pago_nuevo','tercero_nuevo',
    'tercero_edicion','tercero_eliminacion','tercero_ver'];
begin
  if v_nombre is null or v_nombre = '' then raise exception 'El nombre del rol es obligatorio'; end if;
  if exists (select 1 from roles where nombre = v_nombre and (p_id is null or id <> p_id)) then raise exception 'El rol ya existe'; end if;

  if p_id is null then
    insert into roles (nombre, administrador, pagaduria_nuevo, pagaduria_edicion, pagaduria_eliminacion, pagaduria_ver,
      cliente_nuevo, cliente_edicion, cliente_eliminacion, cliente_ver, solicitud_nuevo, solicitud_aprobacion,
      solicitud_ver, credito_desembolso, credito_documento_recibido, credito_ver)
    values (v_nombre, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) returning id into v_id;
  else
    v_id := p_id;
    update roles set nombre = v_nombre where id = v_id;
    if not found then raise exception 'El rol no existe'; end if;
  end if;

  foreach k in array cols loop
    execute format('update roles set %I = $1 where id = $2', k)
      using case when (p_datos->>k) in ('1', 'true') then 1 else 0 end, v_id;
  end loop;
  update roles set informe_ver = coalesce((p_datos->>'informe_ver') in ('1', 'true'), false) where id = v_id;

  if _admins_activos() < 1 then raise exception 'El sistema debe conservar al menos un administrador activo'; end if;
  perform _log(p_actor, 'Roles', case when p_id is null then 'Inserción de rol' else 'Modificación de rol' end,
               case when p_id is null then 'Inserción del rol: ' else 'Modificación del rol: ' end || v_nombre);
  return v_id;
end $$;

-- ───────────── Configuración (fila única) ─────────────
-- p_password_email null o '' = conservar la actual. Nunca se devuelve al cliente.
create or replace function public.guardar_configuracion(p jsonb, p_password_email text, p_actor text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from configuracion) then
    insert into configuracion (nombre, direccion, telefono, email, pagina_web, nit, tipo, enviar_a, usuario_email,
      puerto_salida_email, ssl_email, servidor_email, password_email)
    values ('', '', '', '', '', '', 'NIT', '', '', 465, 1, '', '');
  end if;
  update configuracion set
    nombre = coalesce(p->>'nombre', nombre),
    direccion = coalesce(p->>'direccion', direccion),
    telefono = coalesce(p->>'telefono', telefono),
    email = coalesce(p->>'email', email),
    pagina_web = coalesce(p->>'pagina_web', pagina_web),
    nit = coalesce(p->>'nit', nit),
    tipo = coalesce(p->>'tipo', tipo),
    enviar_a = coalesce(p->>'enviar_a', enviar_a),
    usuario_email = coalesce(p->>'usuario_email', usuario_email),
    puerto_salida_email = coalesce((p->>'puerto_salida_email')::int, puerto_salida_email),
    ssl_email = coalesce((p->>'ssl_email')::int, ssl_email),
    servidor_email = coalesce(p->>'servidor_email', servidor_email),
    password_email = case when coalesce(p_password_email, '') = '' then password_email else p_password_email end
  where true;
  perform _log(p_actor, 'configuración', 'Modificación de configuración',
               case when coalesce(p_password_email, '') = '' then 'Datos de empresa y correo' else 'Datos de empresa y correo (incluye contraseña SMTP)' end);
end $$;

-- ───────────── Estado del sistema ─────────────
create or replace function public.guardar_sistema_bloqueo(
  p_bloqueado boolean, p_titulo text, p_mensaje text, p_aviso_activo boolean, p_aviso_tipo text, p_aviso_mensaje text, p_actor text
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into sistema_bloqueo (id) values (1) on conflict (id) do nothing;
  update sistema_bloqueo set
    bloqueado = p_bloqueado,
    titulo_bloqueo = left(coalesce(nullif(trim(p_titulo), ''), 'Servicio temporalmente suspendido'), 200),
    mensaje_bloqueo = left(coalesce(p_mensaje, ''), 2000),
    aviso_activo = p_aviso_activo,
    aviso_tipo = case when p_aviso_tipo in ('info', 'warning', 'danger', 'success') then p_aviso_tipo else 'warning' end,
    aviso_mensaje = left(coalesce(p_aviso_mensaje, ''), 500),
    actualizado_en = now() at time zone 'utc'
  where id = 1;
  perform _log(p_actor, 'Sistema',
    case when p_bloqueado then 'Bloqueo del sistema ACTIVADO' else 'Bloqueo del sistema DESACTIVADO' end,
    'aviso=' || case when p_aviso_activo then 'si' else 'no' end);
end $$;

-- ───────────── Recuperación de contraseña ─────────────
-- Se guarda el SHA-256 del token (no el token en claro). Válido 2 horas.
create or replace function public.crear_token_recuperacion(p_usuario text, p_token_hash text)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select email into v_email from usuarios where usuario = p_usuario and activo = 1;
  if v_email is null then return null; end if;
  delete from cambiar_contrasena where usuario = p_usuario;
  insert into cambiar_contrasena (token, usuario, created_at) values (p_token_hash, p_usuario, now() at time zone 'utc');
  return v_email;
end $$;

create or replace function public.usar_token_recuperacion(p_token_hash text, p_hash text, p_salt text)
returns text language plpgsql security definer set search_path = public as $$
declare v_usuario text;
begin
  select usuario into v_usuario from cambiar_contrasena
  where token = p_token_hash and created_at > (now() at time zone 'utc') - interval '2 hours';
  if v_usuario is null then raise exception 'El enlace no es válido o ya expiró. Solicite uno nuevo.'; end if;
  update usuarios set password = p_hash, salt = p_salt, intentos_fallidos = 0, bloqueado_hasta = null where usuario = v_usuario;
  delete from cambiar_contrasena where usuario = v_usuario;
  perform _log(v_usuario, 'usuarios', 'Cambio de contraseña', 'Cambio de contraseña del usuario: ' || v_usuario);
  return v_usuario;
end $$;

-- ───────────── Respaldos manuales: cola que atiende el cron del VPS ─────────────
create table if not exists public.respaldos_solicitudes (
  id serial primary key,
  solicitado_por text not null,
  solicitado_en timestamp not null default (now() at time zone 'utc'),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_proceso', 'listo', 'error')),
  archivo text,
  mensaje text,
  terminado_en timestamp
);
alter table public.respaldos_solicitudes enable row level security;
revoke all on public.respaldos_solicitudes from anon, authenticated, public;
grant all on public.respaldos_solicitudes to service_role;
grant usage, select on sequence public.respaldos_solicitudes_id_seq to service_role;

do $$ declare fn text; begin
  foreach fn in array array[
    '_admins_activos(text)',
    'crear_usuario(text,text,text,text,text,int,int[],text)',
    'modificar_usuario(text,text,text,int,int[],text,text,text)',
    'eliminar_usuario(text,text)', 'eliminar_rol(int,text)', 'guardar_rol(int,jsonb,text)',
    'guardar_configuracion(jsonb,text,text)',
    'guardar_sistema_bloqueo(boolean,text,text,boolean,text,text,text)',
    'crear_token_recuperacion(text,text)', 'usar_token_recuperacion(text,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
