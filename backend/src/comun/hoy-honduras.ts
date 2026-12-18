/** Fecha de hoy en Honduras (AAAA-MM-DD), sin importar la zona horaria del servidor. Honduras es UTC-6 todo el año. */
export const hoyHonduras = () => new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
