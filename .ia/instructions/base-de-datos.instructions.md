---
description: "Migraciones, funciones SQL y consultas a Supabase/Postgres."
applyTo: "supabase/migrations/**/*.sql, src/lib/**/*.ts, src/app/**/*.ts, src/app/**/*.tsx"
---

# Base de datos

`.env` apunta a **producción**. No hay ambiente de pruebas.

- Aplicar migraciones, escribir datos o correr `ESCRITURAS=1` requiere autorización expresa en la conversación.
- Para diagnosticar, usa solo lecturas y prefiere conteos a datos personales.

## Migraciones

- Un archivo nuevo por cambio en `supabase/migrations/`, con el número siguiente: `NNNN_descripcion.sql`. No edites una ya
  aplicada.
- Comienza con un comentario que explique qué cambia, por qué y de qué migración depende.
- Que se pueda repetir sin daño: `create or replace`, `if not exists`.
- Todo lo que se aplique en la base queda en el repositorio, y el código que depende de una migración se despliega
  **después** de aplicarla.
- Antes de redefinir una función o vista, busca su **última** definición en todas las migraciones y parte de ella.
- Termina con `notify pgrst, 'reload schema';` si agregas o cambias funciones, vistas o columnas.

## Seguridad

- Tablas nuevas: `enable row level security`, sin políticas, y `revoke all ... from anon, authenticated`.
- Vistas nuevas: `revoke all ... from anon, authenticated`.
- Funciones nuevas, porque Postgres da EXECUTE a PUBLIC por defecto:

  ```sql
  revoke all on function public.mi_funcion(int) from public, anon, authenticated;
  grant execute on function public.mi_funcion(int) to service_role;
  ```

- `security definer` siempre con `set search_path = public`.
- SQL dinámico solo si no hay alternativa: `format()` con `%I` y una lista fija de nombres, y los valores con `using`.

## Integridad

- Una operación de varios pasos va en **una sola función SQL**, no en varias llamadas desde TypeScript.
- Si lees para luego escribir, bloquea la fila con `for update`.
- Respalda cada regla de unicidad con un índice único; comprobar antes de insertar no basta.
- Las operaciones con dinero deben resistir un reintento sin duplicarse.
- Dinero y tasas en `numeric`, nunca en `float` ni `double precision`.
- Fechas de negocio con `_hoy_bogota()`, no `current_date`: el servidor está en UTC.
- No uses `on delete cascade` en tablas de negocio. Borrar un crédito o un cliente no puede llevarse sus pagos.
- Registra cada escritura con `_log(...)`, incluidos los valores que permitan reconstruir lo borrado.

## Consultas desde TypeScript

- Pasa cada respuesta por `ok()` o revisa `error`. Un error ignorado se convierte en un total de $0.
- PostgREST devuelve **máximo 1.000 filas** aunque pidas `.limit(10000)`. Usa `todas()` de `src/lib/documentos/datos.ts` con un
  orden único, o suma en SQL.
- Pide las columnas que necesitas, no `*`.
- Nada de consultas dentro de un ciclo: trae el conjunto con `.in()` o una función SQL.

## Estilo

Palabras clave en minúscula y nombres en español con guion bajo, como las migraciones existentes. Califica las columnas con el
alias de la tabla cuando haya más de una.

---

_Adaptado de `sql-sp-generation` (varias reglas se cambiaron por ser de SQL Server o contrarias a este proyecto), de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
