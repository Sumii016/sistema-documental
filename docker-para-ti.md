# Docker en 5 minutos (para quien instala el SGD)

## Qué es
Docker corre programas dentro de **contenedores**: cajas que ya traen todo lo que el programa necesita (versión exacta de Node, PostgreSQL, etc.). No hay que instalar esas piezas en el servidor.

El SGD son **5 contenedores** que trabajan juntos:

| Contenedor | Qué es |
|---|---|
| `db` | Base de datos PostgreSQL |
| `redis` | Sesiones y cola de lectura de documentos |
| `minio` | Almacenamiento de archivos (compatible con S3) |
| `backend` | La API (NestJS) |
| `web` | El frontend + HTTPS |

`docker compose` los levanta todos juntos usando el archivo `docker-compose.prod.yml`.

## 4 conceptos
- **Imagen**: la "plantilla" del contenedor (se descarga o se construye).
- **Contenedor**: la imagen corriendo.
- **Volumen**: carpeta donde se guardan los **datos** (BD y archivos). Sobrevive aunque el contenedor se apague o se actualice.
- **Compose**: archivo que dice qué contenedores hay y cómo se conectan.

## Comandos que se usan (desde la carpeta del proyecto)

| Para… | Comando |
|---|---|
| Levantar todo (en segundo plano) | `docker compose -f docker-compose.prod.yml up -d` |
| Ver qué está corriendo | `docker compose -f docker-compose.prod.yml ps` |
| Ver errores de un contenedor | `docker compose -f docker-compose.prod.yml logs -f backend` |
| Reiniciar uno | `docker compose -f docker-compose.prod.yml restart backend` |
| Apagar todo (los datos se quedan) | `docker compose -f docker-compose.prod.yml down` |
| Actualizar a una versión nueva | `git pull` y luego `docker compose -f docker-compose.prod.yml up -d --build` |

## ⚠️ Nunca
- **`docker compose down -v`** → la `-v` **borra los volúmenes**: se pierde la base de datos y todos los documentos.
- `docker system prune --volumes` → mismo efecto.
- Poner contraseñas dentro de `docker-compose.prod.yml`. Van en la carpeta `secrets/` (ver INSTALACION.md).

## Si algo falla
1. `docker compose -f docker-compose.prod.yml ps` → ¿algún contenedor dice `Exited` o `Restarting`?
2. `docker compose -f docker-compose.prod.yml logs --tail 100 <nombre>` → leer el error.
3. Mandar ese error a quien desarrolló el sistema (sin contraseñas ni datos de documentos).
