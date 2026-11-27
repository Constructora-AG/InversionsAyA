#!/usr/bin/env bash
# Atiende las solicitudes de respaldo manual hechas desde el panel (tabla respaldos_solicitudes).
set -uo pipefail
exec 9>/tmp/aya-respaldo.lock
flock -n 9 || exit 0
PSQL=(docker exec -i supabase-db psql -U postgres -q -At -v ON_ERROR_STOP=1)
FILA=$("${PSQL[@]}" -F'|' -c "update respaldos_solicitudes set estado='en_proceso'
  where id = (select id from respaldos_solicitudes where estado='pendiente' order by id limit 1 for update skip locked)
  returning id, solicitado_por")
[ -z "$FILA" ] && exit 0
ID=${FILA%%|*}; ACTOR=${FILA#*|}
[[ "$ID" =~ ^[0-9]+$ ]] || exit 1
ERR=$(mktemp)
if F=$(/data/aya-respaldos/respaldo.sh manual "$ACTOR" 2>"$ERR"); then
  "${PSQL[@]}" -c "update respaldos_solicitudes set estado='listo', archivo='$F', terminado_en=now() at time zone 'utc' where id=$ID"
  echo "$(date -u +%FT%TZ) manual #$ID listo: $F"
else
  MSG=$(head -c 300 "$ERR" | tr -d "'\\\\" | tr '\n' ' ')
  "${PSQL[@]}" -c "update respaldos_solicitudes set estado='error', mensaje='$MSG', terminado_en=now() at time zone 'utc' where id=$ID"
  echo "$(date -u +%FT%TZ) manual #$ID error: $MSG"
fi
rm -f "$ERR"
