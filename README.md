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
| `src/app/(panel)/` | Pantallas del panel. |
| `supabase/migrations/` | Vistas y funciones transaccionales (aplicar en orden). |
| `tests/validacion-bd.test.ts` | Recalcula los datos de producción con el motor y compara. |
| `docs/HALLAZGOS.md` | Diferencias, decisiones y hallazgos de la migración. |

## Variables de entorno

| Variable | Uso |
|---|---|
| `SUPABASE_URL` | URL del Supabase (API gateway). |
| `SUPABASE_SERVICE_ROLE_KEY` | Llave de servidor. **Nunca** con prefijo `NEXT_PUBLIC_`. |
| `SESSION_SECRET` | 32+ caracteres aleatorios para firmar la sesión. |

## Desarrollo

```bash
pnpm install
pnpm dev
```

## Pruebas

Configuración en `vitest.config.mts` (alias `@/` y `server-only` neutralizado).

```bash
pnpm test                    # sin base de datos (no lee .env); las pruebas con base se omiten
pnpm test:watch              # lo mismo, en modo observación
pnpm test:bd                 # carga .env y corre también las pruebas contra la base real
pnpm test:bd tests/validacion-bd.test.ts   # un solo archivo
```

`pnpm test:bd` usa la base configurada en `.env` (producción):

- `validacion-bd`, `recalculo-bd` y `documentos` solo leen.
- `api-v2` **crea una API key temporal** y la borra al terminar.
- `escrituras` **modifica datos** y solo corre con `ESCRITURAS=1`. Respaldar antes y restaurar después
  (`qa_respaldo.sql` / `qa_restaurar.sql`):
  `ESCRITURAS=1 pnpm test:bd tests/escrituras.test.tsx`

## Estado de la migración

Hecho: ingreso (bcrypt+salt y MFA del sistema viejo), resumen, créditos, pagos, clientes, solicitudes,
nueva solicitud, aprobación/rechazo/anulación, documentos recibidos, desembolso y registro de pagos.

Pendiente: informes, PDF (pagaré, comprobante, paz y salvo), importación/exportación Excel, recalcular
crédito, maestros (pagadurías, líneas, terceros), administración (usuarios, roles, tasa de usura,
configuración, bitácora), portal del cliente y API v2.
