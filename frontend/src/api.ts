// error con el codigo HTTP, para saber si fue 401, 403, etc
export class ErrorApi extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

// todas las llamadas al backend pasan por aqui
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