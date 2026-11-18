#!/bin/sh
# Crea el usuario docs_app (permisos mínimos) la PRIMERA vez que se crea la base.
# La contraseña la lee psql del secreto: no aparece en la línea de comandos ni en el código.
if [ -f /roles/01-usuario-app.sql ]; then
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\set app_password `cat /run/secrets/postgres_app_password`
\i /roles/01-usuario-app.sql
SQL
else
  echo "AVISO: /roles no está montado. Crear docs_app a mano con db/roles/01-usuario-app.sql"
fi
