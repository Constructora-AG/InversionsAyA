---
description: "Reglas de seguridad basadas en OWASP Top 10 para el panel, la API v2 y el portal público."
applyTo: "src/**/*.ts, src/**/*.tsx, supabase/**/*.sql, next.config.ts"
---

# Seguridad

La app usa la llave `service_role`, que se salta RLS. **La única barrera es la verificación en el servidor.**

## Acceso

- Toda acción, página y ruta del panel llama a `exigirUsuario(permiso)` (o `usuarioActual()` en descargas que responden 403)
  antes de leer o escribir. Ocultar un botón no es control de acceso.
- Los permisos válidos están en `src/lib/auth/permisos.ts`. Pide el más específico, no solo que haya sesión.
- El autor de una operación sale de la sesión, nunca del formulario.
- No confíes en ids, estados, tasas, roles ni totales enviados por el cliente: vuelve a leerlos o a calcularlos.
- Construye a mano el objeto que se guarda, campo por campo. No pases el formulario completo a la base.
- Una lista de permisos o alcances vacía significa «ninguno», nunca «todos».
- Las operaciones sensibles (contraseña, MFA, correo saliente, API keys, usuarios y roles) exigen el permiso más alto que
  corresponda, volver a autenticarse cuando sea posible y quedar en la bitácora.
- Si una verificación falla o da error, se niega el acceso.

## Sesión y credenciales

- La sesión va solo en la cookie `httpOnly` de `src/lib/auth/session.ts`. Nada de tokens en `localStorage` ni en la URL.
- Contraseñas con bcrypt; tokens y API keys con valores aleatorios y guardados como hash.
- Ingreso, recuperación, MFA y formularios públicos llevan límite de intentos atómico en la base (la memoria del proceso no
  se comparte entre instancias de Vercel).
- Las respuestas públicas no revelan si existe un usuario o un cliente.

## Entradas y salidas

- Valida siempre en el servidor: tipo, longitud, rango y valores permitidos.
- El texto del usuario nunca se concatena en SQL. En los filtros `.or()` e `.ilike()` de PostgREST, quita antes `, ( ) * %`.
- No uses `dangerouslySetInnerHTML`. En los correos, pasa cada dato por `esc()` de `src/lib/correo.ts`.
- Escapa el XML de las plantillas de Word y sanea los nombres de archivo de las descargas.
- `fetch` solo a direcciones fijas; redirecciones solo a rutas internas.
- Archivos subidos: revisa tipo, tamaño y ruta en el servidor.
- Al usuario, mensajes claros; al registro del servidor, el detalle. No muestres trazas, SQL ni errores internos.

## Secretos y datos personales

- **El repositorio es público.** No escribas en código, pruebas, documentos ni commits: claves, datos de clientes, direcciones
  de servidores ni fallos de seguridad sin corregir.
- Las variables con prefijo `NEXT_PUBLIC_` llegan al navegador: jamás un secreto.
- No imprimas valores de `.env*`. No registres contraseñas, tokens, cédulas ni cuentas bancarias.
- En las pruebas usa nombres y documentos inventados.

## Dependencias

- Corre `pnpm audit` al agregar o actualizar paquetes, y revisa si el aviso aplica a como se usa aquí.
- `pnpm-lock.yaml` va en el mismo commit que `package.json`.

---

_Adaptado de `security-and-owasp`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
