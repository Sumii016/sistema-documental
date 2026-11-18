#!/bin/sh
# Prepara el almacenamiento la primera vez. Se puede repetir: no borra nada.
set -eu

ROOT_USER=$(cat /run/secrets/minio_root_user)
ROOT_PASS=$(cat /run/secrets/minio_root_password)
APP_KEY=$(cat /run/secrets/storage_app_access_key)
APP_SECRET=$(cat /run/secrets/storage_app_secret_key)

echo "Esperando al almacenamiento..."
until mc alias set sgd http://storage:9000 "$ROOT_USER" "$ROOT_PASS" >/dev/null 2>&1; do
  sleep 2
done

# 1. Bucket con versionado: si un archivo se reemplaza, la versión anterior se conserva
mc mb --ignore-existing sgd/documentos
mc version enable sgd/documentos

# 2. Usuario de la aplicación con permisos mínimos (leer y subir, NO borrar)
mc admin policy create sgd politica-app /deploy/politica-app.json >/dev/null 2>&1 || true
mc admin user add sgd "$APP_KEY" "$APP_SECRET"
mc admin policy attach sgd politica-app --user "$APP_KEY" >/dev/null 2>&1 || true

echo "Almacenamiento listo"
