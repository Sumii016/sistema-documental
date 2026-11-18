// error con el codigo HTTP, para saber si fue 401, 403, etc.
// error con el codigo HTTP, para saber si fue 401, 403, etc.
export class ErrorApi extends Error {
  readonly estado: number;

  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

// Todas las llamadas al backend que devuelven JSON pasan por aqui
export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(`/api${ruta}`, {
    ...opciones,
    credentials: 'same-origin', // manda la cookie sgd.sid
    headers: {
      Accept: 'application/json',
      ...(opciones.body && !(opciones.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...opciones.headers,
    },
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null);
    const mensaje = Array.isArray(cuerpo?.message)
      ? cuerpo.message.join(', ')
      : (cuerpo?.message ?? 'Error inesperado');
    throw new ErrorApi(respuesta.status, mensaje);
  }

  return respuesta.status === 204 ? (undefined as T) : respuesta.json();
}

// para rutas que devuelven un archivo (PDF o imagen) en vez de JSON
export async function apiArchivo(ruta: string): Promise<Blob> {
  const respuesta = await fetch(`/api${ruta}`, { credentials: 'same-origin' });
  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null);
    throw new ErrorApi(respuesta.status, cuerpo?.message ?? 'No se pudo obtener el archivo');
  }
  return respuesta.blob();
}

// Guarda un archivo que ya esta en memoria con el nombre indicado
export function guardarArchivo(archivo: Blob, nombre: string): void {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}