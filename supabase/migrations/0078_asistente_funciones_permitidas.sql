-- AYA Inversiones · 0078 · Asistente IA: lista de funciones permitidas
-- Requiere 0077 (asistente.consulta con revisión de texto y de plan). Parte de esa definición.
--
-- El ejecutor de consultas pasa de una lista de funciones prohibidas a una de funciones PERMITIDAS:
-- lo que no esté en ella se rechaza. Es más fácil de mantener completa y no depende de conocer todas
-- las funciones de cada versión de Postgres. Las demás revisiones de 0077 se conservan.
-- Para habilitar otra función, agréguela a asistente._funciones_permitidas() en una migración nueva,
-- comprobando antes que no ejecute SQL recibido como texto ni lea archivos o configuración.

create or replace function asistente._funciones_permitidas() returns text[]
language sql immutable as $$
  select array[
    -- Palabras del lenguaje y tipos que pueden ir antes de un paréntesis
    'select', 'distinct', 'on', 'all', 'from', 'lateral', 'join', 'using', 'where', 'and', 'or', 'not', 'in', 'exists', 'any', 'some',
    'between', 'like', 'ilike', 'to', 'is', 'as', 'materialized', 'values', 'case', 'when', 'then', 'else', 'by', 'having', 'over',
    'filter', 'group', 'rollup', 'cube', 'sets', 'union', 'intersect', 'except', 'limit', 'offset', 'array', 'row', 'cast',
    'numeric', 'decimal', 'char', 'character', 'varchar', 'varying', 'timestamp', 'timestamptz', 'time', 'interval',
    -- Agregados
    'count', 'sum', 'avg', 'min', 'max', 'string_agg', 'array_agg', 'json_agg', 'jsonb_agg', 'json_object_agg', 'jsonb_object_agg',
    'bool_and', 'bool_or', 'every', 'stddev', 'stddev_pop', 'stddev_samp', 'variance', 'var_pop', 'var_samp', 'corr',
    'percentile_cont', 'percentile_disc', 'mode',
    -- Ventanas
    'row_number', 'rank', 'dense_rank', 'percent_rank', 'cume_dist', 'ntile', 'lag', 'lead', 'first_value', 'last_value', 'nth_value',
    -- Números y condicionales
    'abs', 'ceil', 'ceiling', 'floor', 'round', 'trunc', 'mod', 'div', 'power', 'sqrt', 'exp', 'ln', 'log', 'sign', 'width_bucket',
    'greatest', 'least', 'coalesce', 'nullif',
    -- Texto
    'lower', 'upper', 'initcap', 'length', 'char_length', 'trim', 'btrim', 'ltrim', 'rtrim', 'left', 'right', 'substr', 'substring',
    'position', 'strpos', 'replace', 'translate', 'split_part', 'concat', 'concat_ws', 'reverse', 'starts_with', 'regexp_replace',
    -- Fechas y conversiones
    'now', 'date', 'date_trunc', 'date_part', 'extract', 'age', 'make_date', 'make_interval', 'to_char', 'to_date', 'to_number',
    'to_timestamp', 'generate_series',
    -- Arreglos y JSON
    'unnest', 'cardinality', 'array_length', 'array_to_string', 'json_build_object', 'jsonb_build_object', 'json_build_array',
    'jsonb_build_array', 'to_json', 'to_jsonb'
  ]
$$;

create or replace function asistente.consulta(q text) returns jsonb
language plpgsql security definer set search_path = asistente, pg_temp as $$
declare
  s text := btrim(q);
  codigo text := '';  -- la consulta con cada texto entre comillas simples reducido a ''
  n int; i int := 1; j int; ch text;
  plan jsonb; costo numeric; prohibida text; funcion text; r jsonb;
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

  -- Solo funciones de la lista. Cuenta como llamada todo nombre seguido de paréntesis, también entre
  -- comillas dobles; por eso se rechazan los alias con lista de columnas: t(a, b).
  -- El contenido de las comillas dobles se reduce a "x": un alias como "Nombre (cliente)" es válido.
  codigo := regexp_replace(codigo, '"[^"]*"', '"x"', 'g');
  if codigo ~ '"\s*\(' then raise exception 'No se permiten nombres entre comillas dobles seguidos de paréntesis'; end if;
  select lower(m[1]) into funcion
  from regexp_matches(codigo, '([^\s()\[\],;:.<>=+*/%^|&!~?#@`''"-]+)\s*\(', 'g') m
  where lower(m[1]) <> all (asistente._funciones_permitidas())
  limit 1;
  if funcion is not null then
    raise exception 'Función no permitida en el asistente: %. Usa agregados, ventanas y funciones comunes de texto, número y fecha, y no pongas lista de columnas en los alias.', funcion;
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
revoke all on function asistente._funciones_permitidas() from public, anon, authenticated;

notify pgrst, 'reload schema';
