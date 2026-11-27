# Respaldos de la base de datos (VPS)

Instalados en `/data/aya-respaldos/` del VPS 46.202.178.33 (crontab de root, hora del servidor = UTC):

| Cron | Qué hace |
|---|---|
| `0 8 * * *` | `respaldo.sh auto`: respaldo diario a las 03:00 de Colombia |
| `*/5 * * * *` | `cola.sh`: atiende los respaldos manuales pedidos desde el panel |

- Formato: `pg_dump -Fc -n public` (datos del negocio). Archivo `respaldo_AAAA-MM-DD_HHMMSS_{auto|manual}.dump`.
- Destino: bucket **privado** `respaldos` del Supabase Storage. Retención 31 días.
- Bitácora: módulo `Respaldos`. Registro local: `/data/aya-respaldos/respaldos.log`.
- Respaldo manual: el panel (Respaldos → Crear respaldo) inserta una fila en `respaldos_solicitudes`;
  `cola.sh` la toma en menos de 5 minutos y deja el estado en `listo` o `error`.

Restaurar en una BD vacía con el mismo esquema:

```bash
docker exec -i supabase-db pg_restore -U postgres -d postgres --clean --if-exists --no-owner < respaldo_….dump
```
