# 21 · Login en React: rutas, contexto y sesión

## Las tres piezas
| Pieza | Qué hace | Parecido en PHP / C# |
|---|---|---|
| **React Router** | Decide qué página mostrar según la URL (`/login`, `/facturas`) sin recargar | El `switch` de un `index.php?pagina=` / rutas de ASP.NET MVC |
| **Contexto** (`SesionProvider`) | Guarda "quién está conectado" y lo comparte con todas las páginas | `$_SESSION` disponible en todos los `.php` |
| **Ruta protegida** | Si no hay sesión, manda a `/login` | `if (!isset($_SESSION['usuario'])) header('Location: login.php');` |

## Flujo
```
Abrir la app ─► GET /auth/yo ─┬─ 200 → usuario en el contexto → páginas
                              └─ 401 → usuario = null → /login
Entrar ─► POST /auth/login ─► backend crea la sesión en Redis y manda la cookie sgd.sid
Salir  ─► POST /auth/logout ─► backend borra la sesión → /login
```

## Por qué así (seguridad)
- **El frontend nunca guarda la sesión.** Solo recuerda en memoria quién es; al recargar, pregunta a `/auth/yo`. La prueba real es la cookie httpOnly, que JavaScript no puede leer ni robar.
- **Nada en `localStorage`**: si un script malicioso entrara a la página, ahí lo encontraría.
- **El mensaje de error es genérico** ("Correo o contraseña incorrectos"): no revela si el correo existe.
- **429** = demasiados intentos (el throttler del backend: 5 por minuto).
- **La ruta protegida es comodidad, no seguridad.** Si alguien la salta, el backend igual responde 401/403.

## Hooks usados
| Hook | Para qué |
|---|---|
| `useState` | Guardar un valor que, al cambiar, redibuja la pantalla |
| `useEffect` | Hacer algo al abrir el componente (consultar `/auth/yo`) |
| `useContext` | Leer el contexto de sesión desde cualquier página |
| `useNavigate` | Cambiar de página desde el código |
