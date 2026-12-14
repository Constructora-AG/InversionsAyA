-- Límite de intentos de ingreso atómico (contraseña y código MFA).
--
-- Antes la app leía intentos_fallidos y luego escribía "anterior + 1": varias peticiones
-- simultáneas leían el mismo valor y el límite de 5 se podía superar. Además el paso MFA
-- no revisaba bloqueado_hasta.
--
-- Ahora cada intento se RESERVA antes de verificar la contraseña o el código, con la fila
-- bloqueada (for update): solo pasan p_max intentos por ventana, aunque lleguen a la vez.
-- El ingreso exitoso deja el contador en 0 (registrarIngreso en la app).
--
-- Con MFA un ingreso son dos pasos (contraseña y código) y cada uno reserva un intento. Para que
-- un ingreso legítimo gaste UN solo intento, cuando la contraseña es correcta y falta el código la
-- app llama login_liberar_intento, que devuelve el intento reservado (y quita el bloqueo si ese
-- mismo intento lo había causado). Los códigos fallidos sí siguen gastando cupo.
--
-- Devuelve:
--   {"permitido": false, "existe": false}                       usuario inexistente o inactivo
--   {"permitido": false, "existe": true, "minutos": n}          cuenta bloqueada
--   {"permitido": true, "existe": true, "intentos": n, "ultimo": bool}
--     ultimo = este intento agotó el cupo; si falla, la cuenta queda bloqueada p_minutos.
--
-- bloqueado_hasta se guarda en UTC sin zona (como el sistema original). El ::timestamp
-- tolera que la columna sea timestamp o texto.

create or replace function public.login_reservar_intento(p_usuario text, p_max int, p_minutos int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamp := date_trunc('second', now() at time zone 'utc');
  v_intentos int;
  v_hasta timestamp;
begin
  select coalesce(intentos_fallidos, 0), bloqueado_hasta::timestamp
    into v_intentos, v_hasta
  from usuarios
  where usuario = p_usuario and activo = 1
  for update;
  if not found then
    return jsonb_build_object('permitido', false, 'existe', false);
  end if;

  if v_hasta is not null and v_hasta > v_ahora then
    return jsonb_build_object('permitido', false, 'existe', true,
                              'minutos', greatest(1, ceil(extract(epoch from (v_hasta - v_ahora)) / 60))::int);
  end if;

  -- Bloqueo vencido: empieza una ventana nueva.
  if v_hasta is not null then
    v_intentos := 0;
    v_hasta := null;
  end if;

  v_intentos := v_intentos + 1;
  if v_intentos >= p_max then
    v_hasta := v_ahora + make_interval(mins => p_minutos);
  end if;

  update usuarios set intentos_fallidos = v_intentos, bloqueado_hasta = v_hasta where usuario = p_usuario;
  return jsonb_build_object('permitido', true, 'existe', true, 'intentos', v_intentos, 'ultimo', v_intentos >= p_max);
end $$;

revoke all on function public.login_reservar_intento(text, int, int) from public, anon, authenticated;
grant execute on function public.login_reservar_intento(text, int, int) to service_role;

-- Devuelve el intento reservado en el paso de contraseña cuando esta fue correcta y falta el código MFA.
create or replace function public.login_liberar_intento(p_usuario text, p_max int)
returns void language plpgsql security definer set search_path = public as $$
declare v_intentos int;
begin
  select coalesce(intentos_fallidos, 0) into v_intentos from usuarios where usuario = p_usuario and activo = 1 for update;
  if not found then return; end if;
  v_intentos := greatest(v_intentos - 1, 0);
  -- Si con este intento menos ya no se alcanza el máximo, el bloqueo lo causó la reserva: se quita.
  update usuarios set intentos_fallidos = v_intentos,
    bloqueado_hasta = case when v_intentos < p_max then null else bloqueado_hasta end
  where usuario = p_usuario;
end $$;

revoke all on function public.login_liberar_intento(text, int) from public, anon, authenticated;
grant execute on function public.login_liberar_intento(text, int) to service_role;
notify pgrst, 'reload schema';
