-- AYA Inversiones · 0077 · Asistente IA: ejecutor de consultas más estricto y guardado atómico
-- Requiere 0075 (esquema asistente).
--
-- 1) asistente.consulta(q) es SECURITY DEFINER (corre como el dueño, que puede leer todo). Antes solo
--    la protegía un filtro de texto que se podía saltar con comentarios (public/**/.usuarios), nombres
--    en Unicode (U&"...") o SQL armado dentro de un texto (query_to_xml('select … from pub'||'lic.…')).
--    Ahora:
--    - se separan los textos entre comillas antes de revisar, así que una dirección con «;» o la
--      palabra «do» ya no bloquea una consulta válida;
--    - se rechazan comentarios, $, cadenas E'' y U&, y las funciones que ejecutan SQL desde un texto
--      o leen configuración/archivos;
--    - se revisa el PLAN de la consulta (EXPLAIN, sin ejecutarla): solo puede tocar las tablas de las
--      que salen las vistas del asistente (nunca usuarios, roles, api keys, bitácora, configuración ni
--      conversaciones) y solo funciones de pg_catalog en el FROM;
--    - se rechazan las consultas con costo estimado muy alto. El statement_timeout que se fijaba dentro
--      de la función no aplicaba a la consulta en curso (Postgres arma ese tiempo al iniciar la
--      instrucción), así que se quita.
-- 2) asistente_guardar(): agrega la pregunta y la respuesta a la conversación en la base (mensajes ||
--    nuevos), en vez de reescribir el historial leído antes de la respuesta. Dos preguntas simultáneas
--    ya no se pisan; si la conversación se borró mientras respondía, se crea de nuevo.

-- Tablas de las que leen las vistas del asistente (0075). Cualquier otra tabla queda fuera.
create or replace function asistente._tablas_permitidas() returns text[]
language sql immutable as $$
  select array['public.clientes', 'public.creditos', 'public.lineas_creditos', 'public.pagadurias', 'public.pagos',
               'public.solicitudes', 'public.solicitudes_extraordinarias', 'public.tablas_amortizacion', 'public.terceros']
$$;

-- Costo estimado máximo (unidades del planificador). Ajustable si rechaza consultas legítimas.
create or replace function asistente._costo_maximo() returns numeric
language sql immutable as $$ select 100000000::numeric $$;

create or replace function asistente.consulta(q text) returns jsonb
language plpgsql security definer set search_path = asistente, pg_temp as $$
declare
  s text := btrim(q);
  codigo text := '';  -- la consulta con cada texto entre comillas simples reducido a ''
  n int; i int := 1; j int; ch text;
  plan jsonb; costo numeric; prohibida text; r jsonb;
begin
  s := regexp_replace(s, ';\s*$', '');
  n := length(s);
  if n = 0 or n > 20000 then raise exception 'Consulta vacía o demasiado larga'; end if;

  -- Separa textos ('...', con '' como comilla escapada) e identificadores ("...") del código.
  while i <= n loop
    ch := substr(s, i, 1);
    if ch = '''' then
      j := i + 1;
      loop
        if j > n then raise exception 'Texto entre comillas sin cerrar'; end if;
        if substr(s, j, 1) = '''' then
          if substr(s, j + 1, 1) = '''' then j := j + 2; continue; end if;
          exit;
        end if;
        j := j + 1;
      end loop;
      codigo := codigo || '''''';
      i := j + 1;
    elsif ch = '"' then
      j := strpos(substr(s, i + 1), '"');
      if j = 0 then raise exception 'Identificador entre comillas sin cerrar'; end if;
      codigo := codigo || substr(s, i, j + 1);
      i := i + j + 1;
    else
      codigo := codigo || ch;
      i := i + 1;
    end if;
  end loop;

  if codigo !~* '^(select|with)\s' then raise exception 'Solo se permiten consultas SELECT'; end if;
  if codigo ~ ';' then raise exception 'Una sola consulta, sin punto y coma'; end if;
  if codigo ~ '--|/\*' then raise exception 'No se permiten comentarios en la consulta'; end if;
  if codigo ~ '\$' then raise exception 'No se permiten parámetros ni textos con $'; end if;
  if codigo ~* '(^|[^a-z0-9_])(u&|e'')' then raise exception 'No se permiten textos E'''' ni U&'; end if;
  if codigo ~* '\m(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|copy|call|do|lock|vacuum|analyze|cluster|reindex|refresh|listen|notify|prepare|execute|declare|fetch|discard|reset|set|show|security|returning|into)\M' then
    raise exception 'Consulta no permitida (solo lectura)';
  end if;
  if codigo ~* '\m(pg_\w+|information_schema|query_to_xml\w*|cursor_to_xml\w*|table_to_xml\w*|schema_to_xml\w*|database_to_xml\w*|ts_stat|set_config|current_setting|dblink\w*|lo_\w+|txid_\w+|has_\w+_privilege)\M' then
    raise exception 'Función o catálogo no permitido en el asistente';
  end if;
  if codigo ~* '"?\m(public|auth|storage|extensions|vault|graphql|graphql_public|realtime|net|cron|pgsodium|pgbouncer|supabase_\w+|_realtime|_analytics)\M"?\s*\.' then
    raise exception 'Solo se pueden consultar las vistas del asistente (sin prefijo de esquema)';
  end if;

  perform set_config('transaction_read_only', 'on', true);

  -- Plan sin ejecutar: qué tablas y funciones toca y cuánto cuesta.
  execute 'explain (verbose, format json) ' || s into plan;

  select coalesce(o->>'Schema', '?') || '.' || coalesce(o->>'Relation Name', o->>'Function Name')
    into prohibida
  from jsonb_path_query(plan, 'lax $.** ? (exists (@."Relation Name") || exists (@."Function Name"))') o
  where (o ? 'Relation Name' and coalesce(o->>'Schema', '') <> 'asistente'
         and coalesce(o->>'Schema', '') || '.' || (o->>'Relation Name') <> all (asistente._tablas_permitidas()))
     or (o ? 'Function Name' and coalesce(o->>'Schema', '') not in ('pg_catalog', 'asistente'))
  limit 1;
  if prohibida is not null then
    raise exception 'La consulta toca un objeto fuera de las vistas del asistente (%)', prohibida;
  end if;

  costo := (plan->0->'Plan'->>'Total Cost')::numeric;
  if costo > asistente._costo_maximo() then
    raise exception 'Consulta demasiado pesada (costo estimado %). Agrega filtros, agrupa o evita cruces sin condición.', round(costo);
  end if;

  execute 'select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (' || s || ') z limit 300) t' into r;
  return r;
end $$;

revoke all on function asistente.consulta(text) from public, anon, authenticated;
grant execute on function asistente.consulta(text) to service_role;
revoke all on function asistente._tablas_permitidas() from public, anon, authenticated;
revoke all on function asistente._costo_maximo() from public, anon, authenticated;

-- ── 2) Guardado atómico de conversaciones ──
create or replace function public.asistente_guardar(
  p_id uuid, p_usuario text, p_titulo text, p_historial jsonb, p_nuevos jsonb,
  out id uuid, out titulo text
) language plpgsql security definer set search_path = public as $$
begin
  if p_id is not null then
    update asistente_conversaciones c
       set mensajes = c.mensajes || p_nuevos, updated_at = now()
     where c.id = p_id and c.usuario = p_usuario
    returning c.id, c.titulo into id, titulo;
    if found then return; end if;
  end if;
  -- Nueva, o borrada mientras se respondía: se crea con el historial que se tenía más lo nuevo.
  insert into asistente_conversaciones (usuario, titulo, mensajes)
  values (p_usuario, p_titulo, coalesce(p_historial, '[]'::jsonb) || p_nuevos)
  returning asistente_conversaciones.id, asistente_conversaciones.titulo into id, titulo;
end $$;

revoke all on function public.asistente_guardar(uuid, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.asistente_guardar(uuid, text, text, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
