-- AYA Inversiones · 0080 · API v2: una key sin alcances no tiene acceso
-- Parte de api_v2_autenticar (0052). Misma firma: no depende del orden de despliegue con la aplicación.
-- Antes un alcance vacío se entregaba como '*' (todos los recursos). Ahora se entrega vacío y la
-- aplicación lo trata como «ninguno». Solo '*' da acceso a todo.

create or replace function public.api_v2_autenticar(p_hash text, p_limite int default 120)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare k record; v_ventana int := floor(extract(epoch from now()) / 60)::int; v_usadas int;
begin
  select id, activo, coalesce(trim(scopes), '') as scopes into k
  from api_keys where api_key_hash = p_hash limit 1;
  if not found then return null; end if;
  if not k.activo then
    return jsonb_build_object('id', k.id, 'activo', false, 'scopes', k.scopes);
  end if;

  insert into api_rate_limit (key_id, ventana, contador) values (k.id, v_ventana, 1)
  on conflict (key_id) do update
    set contador = case when api_rate_limit.ventana = v_ventana then api_rate_limit.contador + 1 else 1 end,
        ventana = v_ventana
  returning contador into v_usadas;

  if v_usadas <= p_limite then
    update api_keys set ultimo_uso = now() at time zone 'utc' where id = k.id;
  end if;

  return jsonb_build_object('id', k.id, 'activo', true, 'scopes', k.scopes, 'usadas', v_usadas, 'ventana', v_ventana);
end $$;

revoke all on function public.api_v2_autenticar(text, int) from public, anon, authenticated;
grant execute on function public.api_v2_autenticar(text, int) to service_role;

notify pgrst, 'reload schema';
