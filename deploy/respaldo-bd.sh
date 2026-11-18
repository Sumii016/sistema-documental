#!/bin/sh
# Respaldo diario de la base de datos. Conserva los de los últimos RESPALDO_DIAS días.
set -eu
export PGPASSWORD="$(cat /run/secrets/postgres_password)"
mkdir -p /respaldos/bd

while true; do
  archivo="/respaldos/bd/sgd-$(date +%Y%m%d-%H%M).dump"
  if pg_dump -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$archivo.tmp"; then
    mv "$archivo.tmp" "$archivo"
    echo "$(date '+%F %T') Respaldo de BD listo: $archivo"
  else
    rm -f "$archivo.tmp"
    echo "$(date '+%F %T') ERROR: falló el respaldo de la BD" >&2
  fi
  find /respaldos/bd -name 'sgd-*.dump' -mtime +"${RESPALDO_DIAS:-30}" -delete
  sleep 86400
done
