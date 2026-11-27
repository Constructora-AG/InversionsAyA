-- AYA Inversiones · 0041 · Recuperación de contraseña: como máximo un correo cada 2 minutos por usuario
-- (evita usar el formulario público para inundar el buzón de alguien).
create or replace function public.crear_token_recuperacion(p_usuario text, p_token_hash text)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select email into v_email from usuarios where usuario = p_usuario and activo = 1;
  if v_email is null then return null; end if;
  if exists (select 1 from cambiar_contrasena where usuario = p_usuario
             and created_at > (now() at time zone 'utc') - interval '2 minutes') then
    return null;
  end if;
  delete from cambiar_contrasena where usuario = p_usuario;
  insert into cambiar_contrasena (token, usuario, created_at) values (p_token_hash, p_usuario, now() at time zone 'utc');
  return v_email;
end $$;

revoke all on function public.crear_token_recuperacion(text, text) from public, anon, authenticated;
grant execute on function public.crear_token_recuperacion(text, text) to service_role;
notify pgrst, 'reload schema';
