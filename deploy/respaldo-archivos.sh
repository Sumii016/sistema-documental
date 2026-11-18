#!/bin/sh
# Copia diaria de los documentos (bucket "documentos") a la carpeta de respaldos.
# Solo agrega o actualiza: nunca borra copias.
set -eu
APP_KEY=$(cat /run/secrets/storage_app_access_key)
APP_SECRET=$(cat /run/secrets/storage_app_secret_key)

until mc alias set sgd http://storage:9000 "$APP_KEY" "$APP_SECRET" >/dev/null 2>&1; do
  sleep 5
done
mkdir -p /respaldos/archivos

while true; do
  if mc mirror --overwrite --quiet sgd/documentos /respaldos/archivos; then
    echo "$(date '+%F %T') Respaldo de archivos listo"
  else
    echo "$(date '+%F %T') ERROR: falló el respaldo de archivos" >&2
  fi
  sleep 86400
done
