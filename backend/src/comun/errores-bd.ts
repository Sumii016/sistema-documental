import { QueryFailedError } from 'typeorm';

/** índice único: el mismo archivo no puede estar dos veces en un departamento (sin contar la papelera) */
export const UQ_DOCUMENTO_ARCHIVO = 'uq_documentos_archivo';

/** error 23505 de PostgreSQL = se repite un valor único. Con `indice`: solo si fue ese índice */
export function esDuplicado(e: unknown, indice?: string): boolean {
  if (!(e instanceof QueryFailedError)) return false;
  const { code, constraint } = e.driverError as { code?: string; constraint?: string };
  return code === '23505' && (!indice || constraint === indice);
}
