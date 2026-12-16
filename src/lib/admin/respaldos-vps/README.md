# Respaldos de la base de datos (VPS)

Instalados en `/data/aya-respaldos/` del VPS (crontab de root, hora del servidor = UTC):

| Cron | Qué hace |
|---|---|
| `0 8 * * *` | `respaldo.sh auto`: respaldo diario a las 03:00 de Colombia |
| `*/5 * * * *` | `cola.sh`: atiende los respaldos manuales pedidos desde el panel |

- Formato: `pg_dump -Fc -n public` (datos del negocio). Archivo `respaldo_AAAA-MM-DD_HHMMSS_{auto|manual}.dump`.
- Destino: bucket **privado** `respaldos` del Supabase Storage. Retención 31 días.
- Bitácora: módulo `Respaldos`. Registro local: `/data/aya-respaldos/respaldos.log`.
- Respaldo manual: el panel (Respaldos → Crear respaldo) inserta una fila en `respaldos_solicitudes`;
  `cola.sh` la toma en menos de 5 minutos y deja el estado en `listo` o `error`.

Si cambia `respaldo.sh` o `cola.sh` en el repositorio, hay que copiarlos al VPS: no se despliegan solos.

## Restaurar

Ensáyelo antes en una base aparte: las vistas del esquema `asistente` dependen de las tablas de `public` y
pueden impedir que `--clean` las reemplace.

Detenga el acceso a la API de Supabase (el gateway), no solo la aplicación, hasta terminar.

Son dos pasos. **El segundo es obligatorio**: restaurar crea de nuevo las funciones, y Postgres permite a
todos ejecutar una función recién creada.

```bash
docker exec -i supabase-db pg_restore -U postgres -d postgres --clean --if-exists --no-owner < respaldo_….dump
docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < permisos.sql
```

`permisos.sql` termina con la lista de lo que quedó abierto: debe salir vacía (0 filas). No vuelva a poner
la aplicación en servicio hasta comprobarlo.
