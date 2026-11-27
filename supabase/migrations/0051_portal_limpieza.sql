-- AYA Inversiones · 0051 · Portal: archivos de solicitudes abandonados (> 1 día) para borrarlos por la API de Storage.
create or replace function public.portal_subidas_viejas()
returns table(name text) language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'solicitudes-portal' and o.created_at < now() - interval '1 day'
  limit 200;
$$;
revoke all on function public.portal_subidas_viejas() from public, anon, authenticated;
grant execute on function public.portal_subidas_viejas() to service_role;
notify pgrst, 'reload schema';
