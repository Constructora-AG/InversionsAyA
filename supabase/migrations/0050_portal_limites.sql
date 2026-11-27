-- AYA Inversiones · 0050 · Portal público: límite de intentos por IP (anti-enumeración y antispam)
-- La IP nunca se guarda en claro: la app envía un hash (sha256 con secreto).
-- El bucket privado de Storage `solicitudes-portal` (PDF, 1,5 MB) se crea por la API de Storage.

create table if not exists public.portal_intentos (
  clave text not null,           -- hash de IP
  accion text not null,          -- 'verificar' | 'solicitar'
  ventana timestamptz not null,  -- inicio de la ventana
  contador int not null default 0,
  primary key (clave, accion)
);

alter table public.portal_intentos enable row level security;
revoke all on public.portal_intentos from anon, authenticated, public;
grant all on public.portal_intentos to service_role;

-- Registra un intento y devuelve true si está dentro del límite.
create or replace function public.portal_registrar_intento(p_clave text, p_accion text, p_limite int, p_ventana_seg int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_contador int;
begin
  insert into portal_intentos (clave, accion, ventana, contador)
  values (p_clave, p_accion, now(), 1)
  on conflict (clave, accion) do update
    set contador = case when portal_intentos.ventana < now() - make_interval(secs => p_ventana_seg) then 1 else portal_intentos.contador + 1 end,
        ventana  = case when portal_intentos.ventana < now() - make_interval(secs => p_ventana_seg) then now() else portal_intentos.ventana end
  returning contador into v_contador;

  -- Limpieza oportunista de ventanas viejas (> 1 día).
  delete from portal_intentos where ventana < now() - interval '1 day';
  return v_contador <= p_limite;
end $$;

revoke all on function public.portal_registrar_intento(text, text, int, int) from public, anon, authenticated;
grant execute on function public.portal_registrar_intento(text, text, int, int) to service_role;

notify pgrst, 'reload schema';
