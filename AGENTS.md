# AYA Inversiones · Directrices para agentes de IA

Este archivo es la única fuente de directrices del proyecto. `CLAUDE.md` solo lo importa: los cambios se hacen aquí o en
`.claude/instructions/`.

Panel de créditos por libranza: Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Supabase/Postgres autoalojado y
Vercel. Estructura, variables y pendientes en [README.md](README.md); reglas heredadas del sistema PHP en
[docs/HALLAZGOS.md](docs/HALLAZGOS.md).

## Reglas que siempre aplican

1. **`.env` apunta a producción.** Escribir datos, aplicar migraciones o correr `ESCRITURAS=1` requiere autorización expresa.
2. **El repositorio es público.** Nada de secretos, datos de clientes ni fallos de seguridad sin corregir en código, documentos
   o commits.
3. **Permisos en el servidor.** Toda acción, página y ruta del panel empieza por `exigirUsuario(permiso)`.
4. **El dinero se calcula en un solo lugar:** `src/lib/finanzas/` y las funciones SQL. No repitas fórmulas en las pantallas. Si
   algo parece un error, revisa `docs/HALLAZGOS.md`: puede ser una réplica deliberada. Las reglas de negocio no se cambian sin
   preguntar.
5. **Fechas en hora de Bogotá:** `hoyBogota()` en TypeScript y `_hoy_bogota()` en SQL. El servidor está en UTC.
6. **Ningún error en silencio.** Usa `ok()` o revisa `error` en cada consulta.
7. **Todo en español:** interfaz, nombres, comentarios, commits y respuestas.
8. **Commits en `main`.** No crees ramas sin permiso.

## Instrucciones por tema

Antes de trabajar en un tema, **lee completo el archivo que corresponda**. Si una tarea toca varios, léelos todos. No hace falta
cargar los demás.

| Cuando vayas a… | Lee |
|---|---|
| Modificar cualquier código | [cambios-de-codigo](.claude/instructions/cambios-de-codigo.instructions.md) |
| Crear o cambiar páginas, acciones, rutas o formularios | [nextjs-react](.claude/instructions/nextjs-react.instructions.md) |
| Tocar sesión, permisos, entradas de usuario, API, portal, archivos o dependencias | [seguridad](.claude/instructions/seguridad.instructions.md) |
| Escribir migraciones, funciones SQL o consultas | [base-de-datos](.claude/instructions/base-de-datos.instructions.md) |
| Cambiar pantallas o estilos | [accesibilidad](.claude/instructions/accesibilidad.instructions.md) |
| Trabajar con listas grandes, informes, PDF, Excel o el sitio público | [rendimiento](.claude/instructions/rendimiento.instructions.md) |
| Corregir un error o cambiar una regla de negocio | [pruebas](.claude/instructions/pruebas.instructions.md) |
| Tocar el Asistente IA | [asistente-ia](.claude/instructions/asistente-ia.instructions.md) |
| Revisar cambios | [revision-de-codigo](.claude/instructions/revision-de-codigo.instructions.md) |

## Habilidades

Procedimientos paso a paso en `.claude/skills/`. Claude Code las carga solo; otros agentes deben abrir el archivo.

| Cuando vayas a… | Usa |
|---|---|
| Corregir un error o comprobar que una prueba sirve | [red-green-proof](.claude/skills/red-green-proof/SKILL.md) |
| Dar por terminada una pantalla, un formulario o un cambio de estilos | [design-qa](.claude/skills/design-qa/SKILL.md) |

## Revisores

Agentes en `.claude/agents/` que leen el cambio con ojos nuevos y solo informan: no pueden modificar archivos ni ejecutar comandos.
Úsalos antes del commit, y diles qué archivos cambiaron y qué se quería lograr. Verifica sus hallazgos antes de corregir.

| Si el cambio toca… | Usa |
|---|---|
| Pagos, intereses, cuotas, mora, saldos, informes o el SQL que los calcula | [revisor-cartera](.claude/agents/revisor-cartera.md) |
| Permisos, sesión, entradas de usuario, API, portal, asistente o migraciones | [revisor-seguridad](.claude/agents/revisor-seguridad.md) |

Si hay contradicción, manda este orden: lo que pida la persona en la conversación, este archivo, las instrucciones por tema, las
habilidades.

## Comandos

```bash
pnpm dev                        # desarrollo
pnpm typecheck                  # tipos
pnpm lint --max-warnings 0      # ESLint, igual que el CI
pnpm test                       # pruebas sin base de datos
pnpm build                      # compilación de producción
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
