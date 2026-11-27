-- AYA Inversiones · 0031 · Tasa de usura (réplica de administrador/modelos/tasa_usura.php)

-- Guarda la tasa vigente (id = 1) y la registra en el historial del mes (hora Colombia).
-- Igual que TasaUsuraModelo::guardar(): si el mes ya existe solo se actualiza la tasa.
create or replace function public.usura_guardar(p_tasa numeric, p_fuente text default 'web')
returns void language plpgsql security definer set search_path = public as $$
declare v_mes int; v_anio int; v_id int;
begin
  if p_tasa is null or p_tasa <= 0 or p_tasa > 100 then
    raise exception 'La tasa debe ser un valor entre 0 y 100';
  end if;
  insert into tasa_usura (id, tasa, fecha_actualizacion) values (1, p_tasa, now() at time zone 'utc')
  on conflict (id) do update set tasa = excluded.tasa, fecha_actualizacion = excluded.fecha_actualizacion;

  v_mes := extract(month from (now() at time zone 'America/Bogota'))::int;
  v_anio := extract(year from (now() at time zone 'America/Bogota'))::int;
  select id into v_id from tasa_usura_historial where mes = v_mes and anio = v_anio limit 1;
  if v_id is not null then
    update tasa_usura_historial set tasa = p_tasa where id = v_id;
  else
    insert into tasa_usura_historial (tasa, mes, anio, fuente)
    values (p_tasa, v_mes, v_anio, (case when p_fuente = 'manual' then 'manual' else 'web' end)::tasa_usura_historial_fuente_t);
  end if;
end $$;

-- Aplica la tasa al interés de TODAS las líneas (capearLineasCredito).
-- "actualizadas" cuenta solo las líneas que cambiaron (como rowCount de MySQL).
create or replace function public.usura_capear(p_tasa numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_total int; v_n int;
begin
  if p_tasa is null or p_tasa <= 0 or p_tasa > 100 then
    raise exception 'Ingrese una tasa válida entre 0.01 y 100 (o guárdela primero).';
  end if;
  select count(*) into v_total from lineas_creditos;
  update lineas_creditos set interes = p_tasa where interes is distinct from p_tasa;
  get diagnostics v_n = row_count;
  return jsonb_build_object('total', v_total, 'actualizadas', v_n);
end $$;

do $$ declare fn text; begin
  foreach fn in array array['usura_guardar(numeric,text)', 'usura_capear(numeric)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
