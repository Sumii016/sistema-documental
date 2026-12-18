# Instalación del SGD (ambiente de pruebas)

Guía para TI. Antes de empezar, leer **docker-para-ti.md** (5 minutos).

> En todos los comandos: estar en la carpeta del proyecto. Para no escribir tanto, primero:
> ```bash
> alias sgd='docker compose -f docker-compose.prod.yml'
> ```
> (Si se cierra la terminal, volver a escribirlo.)

---

## 0. Requisitos del servidor
- Linux (Ubuntu Server recomendado), **4 GB RAM, 2 CPU, 100 GB de disco**.
- **Docker Engine + Docker Compose** y **Git**. Verificar:
  ```bash
  docker --version && docker compose version && git --version
  ```
- Un nombre en la red interna (ej. `sgd.didemo.local`) que apunte a la IP del servidor.
- Firewall: abrir **solo 443** (y 80, que redirige a 443) **solo para la red de la oficina**. Nada desde internet.

## 1. Bajar el código
```bash
git clone <URL-DEL-REPOSITORIO> sgd
cd sgd
```

## 2. Crear las contraseñas (secretos)
```bash
bash scripts/generar-secretos.sh
```
Crea `secrets/*.txt` con contraseñas aleatorias. **Nadie tiene que conocerlas.**
- Guardar una **copia de la carpeta `secrets/`** en la bóveda de TI (sin ella no se puede restaurar un respaldo).
- Nunca subirla a Git, ni mandarla por correo o chat.

## 3. Configuración
```bash
cp .env.prod.example .env
nano .env
```
Cambiar:
| Variable | Valor |
|---|---|
| `SGD_DOMINIO` / `SGD_URL` | El nombre de la red interna (ej. `sgd.didemo.local` / `https://sgd.didemo.local`) |
| `EMPRESA_RTN` | Lo entrega la desarrolladora **en persona** |
| `EMPRESA_NOMBRE` | El nombre de la empresa como sale en las facturas |
| `SAP_URL` | Dirección del servicio de SAP, con `https://`. Vacío = apagado |
| `RUTA_ESCANEOS` | Ruta completa de la carpeta compartida de las impresoras (ej. `/srv/sgd/escaneos`). Vacío = apagado |
| `ESCANEOS_SERVIDOR` | Nombre o IP que se escribe en cada impresora. Vacío = `SGD_DOMINIO` |
| `RUTA_RESPALDOS` | Una carpeta en **otro disco** o carpeta de red (ej. `/mnt/respaldos/sgd`) |

**Solo si se usan impresoras:** la API corre con el usuario 1000 y tiene que poder leer y borrar lo que llega:
```bash
sudo install -d -o 1000 -g 1000 -m 2770 /srv/sgd/escaneos
```
Compartirla en la red (Samba) con un usuario solo para escanear, como `escaner-sgd`. En el recurso compartido usar `force user` y `force group` con la cuenta 1000, para que la API pueda borrar los archivos. Abrir el puerto 445 **solo** para las IP de las impresoras.

## 4. Levantar la base y el almacenamiento (primera vez)
```bash
sgd up -d db redis storage storage-init
sgd ps
```
Esperar a que `db` y `redis` digan **healthy** y `storage-init` diga **Exited (0)**.
Si `storage-init` no dice `(0)`: `sgd logs storage-init`.

## 5. Crear las tablas (migraciones)
```bash
sgd build herramientas
sgd run --rm herramientas node ./node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
```
Debe terminar sin errores y listar las migraciones ejecutadas.

## 6. Crear el primer administrador
```bash
sgd run --rm herramientas node dist/scripts/crear-usuario.js
```
Pide correo, nombre, rol (`ADMIN`) y la contraseña **oculta**. Esa persona luego crea a los demás desde el sistema.

## 7. Levantar todo
```bash
sgd up -d --build
sgd ps
```
Todos deben estar `running` / `healthy` (menos `storage-init`: `Exited (0)` es lo normal).

## 8. Certificado HTTPS
El sistema usa un certificado de una **autoridad interna** que crea Caddy. Para que los navegadores no muestren aviso, instalar esa autoridad en las PCs (por GPO, por ejemplo):
```bash
sgd cp web:/data/caddy/pki/authorities/local/root.crt ./sgd-autoridad.crt
```
*Alternativa:* si TI tiene certificado de la empresa, ponerlo en `deploy/certs/` y en `deploy/Caddyfile` cambiar `tls internal` por `tls /certs/sgd.crt /certs/sgd.key` (y montar la carpeta en el servicio `web`).

## 9. Prueba final
1. Abrir `https://sgd.didemo.local` → iniciar sesión con el ADMIN.
2. Crear un departamento y un usuario de prueba.
3. Subir un documento **ficticio**, buscarlo, abrirlo y descargarlo.
4. Revisar que haya respaldos:
   ```bash
   sgd logs respaldo-bd respaldo-archivos
   ls -R <RUTA_RESPALDOS>
   ```

---

## Uso diario

| Para… | Comando |
|---|---|
| Ver estado | `sgd ps` |
| Ver errores | `sgd logs --tail 100 api` |
| Reiniciar la API | `sgd restart api` |
| Apagar (los datos se quedan) | `sgd down` |

## Actualizar a una versión nueva
```bash
git pull
sgd build
sgd run --rm herramientas node ./node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
sgd up -d
```
Antes de actualizar, confirmar que hay un respaldo de BD de ese día.

## Restaurar un respaldo de la base (emergencia)
Hacerlo **con la desarrolladora**:
```bash
sgd stop api
sgd exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < <RUTA_RESPALDOS>/bd/sgd-AAAAMMDD-HHMM.dump
sgd start api
```
Los archivos están en `<RUTA_RESPALDOS>/archivos` (copia del bucket `documentos`).

## ⚠️ Nunca
- `sgd down -v` o `docker system prune --volumes` → **borra la base y los documentos**.
- Escribir contraseñas en `.env`, `docker-compose.prod.yml` o en Git.
- Abrir puertos de la BD, Redis o almacenamiento: no hace falta, todo va por la red interna de Docker.
