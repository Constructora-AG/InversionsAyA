#!/usr/bin/env bash
# Respaldo de la BD de AYA (esquema public) → bucket privado "respaldos" del Supabase Storage.
# Uso: respaldo.sh [auto|manual] [usuario]   · Retención: 31 días.
set -euo pipefail
umask 077
MODO="${1:-auto}"
ACTOR="${2:-superadmin}"
[[ "$MODO" =~ ^(auto|manual)$ ]] || { echo "modo inválido" >&2; exit 2; }
[[ "$ACTOR" =~ ^[A-Za-z0-9._-]{1,50}$ ]] || ACTOR=superadmin
KEY=$(grep '^SERVICE_ROLE_KEY=' /data/supabase-aya/.env | cut -d= -f2-)
GW=http://127.0.0.1:8001
BUCKET=respaldos
H=(-H "Authorization: Bearer $KEY" -H "apikey: $KEY")
F="respaldo_$(TZ=America/Bogota date +%F_%H%M%S)_${MODO}.dump"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# Con permisos (sin --no-privileges): si no, al restaurar las funciones quedan abiertas a la llave pública.
docker exec supabase-db pg_dump -U postgres -d postgres -Fc -n public --no-owner > "$TMP/$F"
[ -s "$TMP/$F" ] || { echo "El volcado quedó vacío" >&2; exit 1; }

curl -sSf -X POST "$GW/storage/v1/object/$BUCKET/$F" "${H[@]}" -H "Content-Type: application/octet-stream" --data-binary @"$TMP/$F" >/dev/null

# Retención: borrar respaldos de más de 31 días.
LIMITE=$(date -u -d '31 days ago' +%FT%T)
VIEJOS=$(curl -sSf -X POST "$GW/storage/v1/object/list/$BUCKET" "${H[@]}" -H "Content-Type: application/json" \
  -d '{"prefix":"","limit":1000,"offset":0}' | jq -c --arg lim "$LIMITE" '[.[] | select(.created_at != null and .created_at < $lim) | .name]')
if [ "$VIEJOS" != "[]" ]; then
  curl -sSf -X DELETE "$GW/storage/v1/object/$BUCKET" "${H[@]}" -H "Content-Type: application/json" -d "{\"prefixes\": $VIEJOS}" >/dev/null
fi

TAM=$(du -h "$TMP/$F" | cut -f1)
docker exec supabase-db psql -U postgres -q -At -c \
  "insert into log (usuario, modulo, accion, extra, fecha) values ('$ACTOR', 'Respaldos', 'Respaldo $MODO creado ($TAM)', '$F', now() at time zone 'utc')"
echo "$F"
