# 20 · Frontend con React + Vite

## Qué es cada cosa
| Pieza | Qué hace | Parecido en lo que ya conoces |
|---|---|---|
| **React** | Construye la página con *componentes* (funciones que devuelven HTML) | Una vista de PHP que se arma por partes (`include`) |
| **TypeScript** | JavaScript con tipos | Como C#: avisa errores antes de ejecutar |
| **Vite** | Servidor de desarrollo (puerto 5173) y empaquetador para producción | `php -S` + algo que minimiza el JS/CSS |
| **JSX / `.tsx`** | HTML escrito dentro del código | Mezclar HTML y PHP en un `.php` |

## Cómo habla con el backend
```
Navegador ──► Vite :5173 ──(/api/*)──► NestJS :3000
                └── resto: la página React
```
- El **proxy** de Vite reenvía todo lo que empieza con `/api` al backend.
- Para el navegador todo viene del **mismo origen** (5173), así la cookie `sgd.sid` (httpOnly) viaja sola y no hay problemas de CORS.
- En producción se hace lo mismo con un servidor web (nginx) delante.

## Reglas de seguridad del frontend
1. **Todo lo del frontend es público.** Cualquiera puede ver el JS en el navegador. Nunca pongas claves, contraseñas ni URLs internas sensibles aquí, ni en `frontend/.env`.
2. **La sesión vive en la cookie httpOnly**, que JavaScript no puede leer. Nunca guardes tokens ni datos del usuario en `localStorage`.
3. **El frontend no decide permisos.** Ocultar el botón "Usuarios" a un CARGADOR es solo comodidad; quien protege es el backend (`RolesGuard`).
4. React escapa el texto automáticamente. No uses `dangerouslySetInnerHTML`.

## Comandos
| Comando (desde `frontend\`) | Para qué |
|---|---|
| `npm run dev` | Levanta Vite en http://127.0.0.1:5173 |
| `npm run build` | Genera `dist/` para producción |
| `npm run lint` | Revisa el código |

> Backend y frontend corren al mismo tiempo, en **dos terminales**: una en `backend\` (`npm run start:dev`) y otra en `frontend\` (`npm run dev`).
