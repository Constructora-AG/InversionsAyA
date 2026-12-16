# AYA Inversiones · Panel de créditos

Reescritura en Next.js del sistema PHP de **Inversiones y Soluciones A&A S.A.S.** (créditos por libranza).

- **App**: Next.js 16 (App Router, Server Actions), desplegada en Vercel.
- **Base de datos**: Supabase self-hosted (Postgres) en el VPS, migrada desde MySQL `financiera`.
- **Acceso a datos**: solo desde el servidor con la llave `service_role`. Todas las tablas tienen RLS sin
  políticas: la llave pública no lee nada.

## Estructura

| Ruta | Qué hay |
|---|---|
| `src/lib/finanzas/motor.ts` | Motor financiero (plan de pagos, pagos). Traducción fiel del original. |
| `src/lib/auth/` | Sesión firmada (cookie httpOnly, 2 h), contraseñas bcrypt+salt compatibles, TOTP. |
| `src/app/panel/` | Pantallas del panel. |
| `supabase/migrations/` | Vistas y funciones transaccionales (aplicar en orden). |
| `tests/validacion-bd.test.ts` | Recalcula los datos de producción con el motor y compara. |
| `docs/HALLAZGOS.md` | Diferencias, decisiones y hallazgos de la migración. |

## Variables de entorno

| Variable | Uso |
|---|---|
| `SUPABASE_URL` | URL del Supabase (API gateway). |
| `SUPABASE_SERVICE_ROLE_KEY` | Llave de servidor. **Nunca** con prefijo `NEXT_PUBLIC_`. |
| `SESSION_SECRET` | 32+ caracteres aleatorios para firmar la sesión. |
| `CRON_SECRET` | Secreto de las tareas programadas (`/api/cron/*`). Sin él responden 401 y no se actualizan la mora ni la tasa de usura. |
| `SMTP_PASSWORD` | Opcional. Contraseña del correo saliente; si existe, reemplaza la guardada en `configuracion`, y para cambiar el servidor de correo hay que escribir esa misma. |
| `PORTAL_SOLICITUD_EN_LINEA` | Opcional. `0` desactiva la solicitud en línea del sitio público. |
| `ANTHROPIC_API_KEY` | Clave de la API de Anthropic para el Asistente IA (Cartera → Asistente IA). Sin ella el asistente no se activa. |
| `ASISTENTE_MODELO` | Opcional. Modelo de Claude del asistente; por defecto `claude-opus-5-5`. |

## Desarrollo

Funciona con **Node 22.12+, 24 o 26** (campo `engines` de `package.json`; las dependencias no admiten
20, 23 ni 25). Vercel usa la más alta del rango (26) y el CI verifica las tres.

```bash
pnpm install
pnpm dev
pnpm typecheck               # tipos (genera antes los tipos de rutas de Next)
pnpm lint                    # ESLint
pnpm build                   # compilación de producción
```

Lo mismo corre el CI en cada push a `main` y en cada pull request, junto con `pnpm test`.

## Pruebas

Configuración en `vitest.config.mts` (alias `@/` y `server-only` neutralizado).

```bash
pnpm test                    # sin base de datos (no lee .env); las pruebas con base se omiten
pnpm test:watch              # lo mismo, en modo observación
pnpm test:bd                 # carga .env y corre también las pruebas contra la base real
pnpm test:bd tests/validacion-bd.test.ts   # un solo archivo
```

`pnpm test:bd` usa la base configurada en `.env` (producción):

- `validacion-bd`, `recalculo-bd`, `documentos` y `asistente-bd` solo leen.
- `api-v2` **crea una API key temporal** y la borra al terminar.
- `escrituras` **modifica datos** y solo corre con `ESCRITURAS=1`. Respaldar antes y restaurar después
  (`qa_respaldo.sql` / `qa_restaurar.sql`):
  `ESCRITURAS=1 pnpm test:bd tests/escrituras.test.tsx`

## Estado de la migración

### Hecho

- **Ingreso:** bcrypt+salt y MFA del sistema viejo. Límites cada 15 minutos: 5 contraseñas por
  usuario desde una conexión, 20 por cuenta en total y 5 códigos MFA (`src/lib/auth/intentos.ts`).
  Al cambiar la contraseña o el MFA se cierran las demás sesiones.
- **Cartera:** resumen, créditos, pagos, clientes y solicitudes; nueva solicitud, aprobación,
  rechazo y anulación, documentos recibidos, desembolso, registro y eliminación de pagos, recálculo
  de crédito y «Calcular saldo» a una fecha.
- **Documentos:** PDF de solicitud y plan, pagos, proyección, liquidación para terminación con
  historial de pagos, comprobante y paz y salvo; documentos para firmar de una solicitud nueva
  (pagaré con carta de instrucciones, contrato de libranza y libranza), llenos desde las plantillas
  de `src/lib/documentos/plantillas/`.
- **Cuotas extraordinarias:** se pactan en «Nueva solicitud» y se guardan con ella
  (`solicitudes_extraordinarias` y `solicitudes.primera_cuota`); salen en la ficha y en el PDF y el
  Excel de la solicitud. Con extraordinarias pactadas la cuota se calcula descontándolas: todas
  las cuotas bajan por igual y el plazo se mantiene (`planConExtraordinariasPactadas`); la libranza
  lleva esa cuota. Al recibir cada una se registra en el crédito como abono extraordinario
  (`pagos.extraordinario`) y se mantienen cuota y plazo; si llega incompleta, la última cuota cierra
  lo que falte. Un abono NO pactado mantiene la cuota y acorta el plazo. La extraordinaria es una
  fila aparte, sin número, y solo se recalculan las cuotas futuras. El abono ocupa
  un período interno (`pagos.periodo` no tiene huecos), pero no cuenta como cuota en cuotas pagadas,
  plazo, cartera por edades, informes, exportaciones ni documentos (`v_pagos.numero_cuota`,
  `v_creditos.abonos_extraordinarios`; ver `src/lib/creditos/abonos.ts`).
- **Plazo de mora:** 15 días quincenal y 31 mensual desde el último pago, o el plazo propio de la
  pagaduría (`pagadurias.dias_gracia_mora`, editable en su ficha). Ver `src/lib/creditos/mora.ts`.
- **Créditos saldados y saldos residuales:** un residuo (saldo de $40.000 o menos con todas las
  cuotas del plan pagadas) no se muestra en pagos, lista de créditos, informes ni exportaciones y se
  revisa en Créditos → «Saldos residuales». Estado «Saldado» (7): el residuo se da por pagado, sin
  intereses ni mora, con paz y salvo. Se aplica solo al registrar o importar el pago que completa el
  plan, en bloque desde «Saldos residuales» o a mano en la ficha (cualquier saldo activo de $40.000
  o menos; permiso `credito_desembolso`), y se puede reabrir. Un crédito saldado no se recalcula ni
  se le eliminan pagos sin reabrirlo. Ver `src/lib/creditos/saldado.ts`.
- **Pagos repetidos:** un pago con el mismo crédito, fecha y valor que otro ya registrado se omite al
  importar (se puede volver a subir un archivo a medias, con la misma fecha) y en la ficha pide
  confirmación. Si el archivo parece ya importado con otra fecha cercana, se pide confirmar antes.
  El formulario se rechaza si el crédito ya tiene un pago más reciente que el que mostraba la pantalla. Ver
  `src/lib/creditos/pagos-iguales.ts`.
- **Excel:** importación de clientes y pagos; exportaciones de créditos, cartera, pagos y solicitudes.
- **Informes:** 11 informes de cartera, mora, proyección y resultados.
- **Maestros:** pagadurías, líneas de crédito y terceros.
- **Administración:** usuarios, roles, tasa de usura, configuración (el correo saliente solo lo cambia
  el superadmin), bitácora, respaldos, API keys
  y bloqueo del sistema (quita todos los permisos, también a las sesiones abiertas y a las descargas,
  salvo al superadmin).
- **Sitio público:** simulador y solicitud en línea (pide cédula y nombre, y no muestra datos del cliente). **API v2** y tareas programadas (`api/cron`).
- **Interfaz:** esqueletos de carga, filtros sin recarga completa y páginas de error y 404 en español.
- **CI** (`.github/workflows/ci.yml`): tipos, lint, pruebas sin base y compilación en cada push a
  `main` y en cada pull request.

### Pendiente

- **Documentos para firmar:**
  - Consecutivo propio del pagaré y de la libranza: hoy el número queda en blanco.
  - Domicilio y lugar de expedición de la cédula en la ficha del cliente: hoy también quedan en blanco.
  - Generarlos también desde la solicitud guardada y desde el crédito.
- **Cuotas extraordinarias:** editar las pactadas de una solicitud ya guardada (hoy se fijan al
  crearla; si se modifican monto o plazo, la ficha avisa cuando ya no caben en el plan); «Recalcular
  crédito» no distingue los abonos del plan.
- **Extraordinarias en líneas con corretaje anual (regla PROVISIONAL):** se permiten; el recargo se
  cobra solo en el primer aniversario (cuota 12 mensual / 24 quincenal), sobre el saldo que haya en
  esa cuota, es decir, después de las extraordinarias. Tras un abono no se ajusta
  `solicitudes.valor_corretaje` al nuevo recargo. Pendiente de confirmar con la empresa: si el
  recargo es solo el primer año o cada año, sobre qué saldo se calcula y qué pasa si el crédito
  termina antes del aniversario (ver `docs/HALLAZGOS.md`).
- **Créditos saldados, parte que necesita cambios en la base:** un permiso propio para saldar
  (hoy usa `credito_desembolso`); y que las funciones SQL de totales (resumen del panel, KPI de
  cartera, informe contable) excluyan también los residuos activos que aún no se saldan (los
  saldados ya quedan fuera porque solo cuentan los estados 2-4); `actualizar_moroso` y la mora de
  `v_creditos` tampoco distinguen los residuos aún no saldados (se resuelve saldándolos).
- **Ambiente de pruebas (staging):** hoy `pnpm test:bd` corre contra producción.
- **Calidad:**
  - Monitoreo de errores en producción.
  - Tipos generados de la base (`supabase gen types`).
  - Pruebas de los flujos completos en el navegador.
- **Rendimiento:**
  - Menos consultas en serie en la ficha del crédito.
  - Revisar los índices de `pagos(credito, periodo)` y `tablas_amortizacion(solicitud, periodo)`.
- **Seguridad del sistema PHP**, mientras siga activo: ver `docs/HALLAZGOS.md`.
