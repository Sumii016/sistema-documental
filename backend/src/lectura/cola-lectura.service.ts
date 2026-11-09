import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { LecturaService } from './lectura.service';

const CADA_MS = 5_000; // cada cuánto revisa si hay documentos pendientes
const MAX_INTENTOS = 3;

interface Trabajo {
  id: string;
  object_key: string;
  mime_type: string;
  intentos_lectura: number;
}

/**
 * Cola de lectura en segundo plano, usando la propia tabla `documentos`:
 * PENDIENTE -> PROCESANDO -> LEIDO (o ERROR después de 3 intentos).
 *
 * "FOR UPDATE SKIP LOCKED" toma un documento que nadie más esté leyendo:
 * aunque haya 2 copias de la API, nunca leen el mismo documento a la vez.
 * Si la API se reinicia, lo pendiente sigue en la BD: no se pierde nada.
 */
@Injectable()
export class ColaLecturaService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(ColaLecturaService.name);
  private temporizador?: NodeJS.Timeout;
  private ocupado = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly lectura: LecturaService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.OCR_HABILITADO === 'false') {
      this.log.warn('Lectura automática desactivada (OCR_HABILITADO=false)');
      return;
    }
    this.temporizador = setInterval(() => void this.procesarPendientes(), CADA_MS);
  }

  onModuleDestroy() {
    clearInterval(this.temporizador);
  }

  /** Lee uno tras otro hasta vaciar la cola. Si ya está trabajando, no empieza otra vuelta. */
  async procesarPendientes(): Promise<void> {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      await this.marcarAtascados();
      while (await this.procesarUno()) {
        // sigue con el siguiente
      }
    } catch (e) {
      this.log.error(`Falla en la cola de lectura: ${(e as Error).name}`);
    } finally {
      this.ocupado = false;
    }
  }

  /** Documentos que se quedaron "PROCESANDO" (la API se cayó a medias) y ya no tienen intentos */
  private async marcarAtascados() {
    await this.dataSource.query(
      `UPDATE documentos SET estado_lectura = 'ERROR'
        WHERE estado_lectura = 'PROCESANDO'
          AND lectura_iniciada_en < now() - interval '10 minutes'
          AND intentos_lectura >= $1`,
      [MAX_INTENTOS],
    );
  }

  private async procesarUno(): Promise<boolean> {
    // 1. Tomar UN documento pendiente (o atascado con intentos disponibles)
    const [filas] = (await this.dataSource.query(
      `UPDATE documentos
          SET estado_lectura = 'PROCESANDO',
              lectura_iniciada_en = now(),
              intentos_lectura = intentos_lectura + 1
        WHERE id = (
          SELECT id FROM documentos
           WHERE eliminado_en IS NULL
             AND intentos_lectura < $1
             AND ((estado_lectura = 'PENDIENTE'
                   AND (lectura_iniciada_en IS NULL
                        OR lectura_iniciada_en < now() - interval '1 minute'))
                        OR (estado_lectura = 'PROCESANDO'
                      AND lectura_iniciada_en < now() - interval '10 minutes'))
           ORDER BY subido_en
           LIMIT 1
           FOR UPDATE SKIP LOCKED)
        RETURNING id, object_key, mime_type, intentos_lectura`,
      [MAX_INTENTOS],
    )) as [Trabajo[], number];

    const trabajo = filas[0];
    if (!trabajo) return false; // cola vacía

    // 2. Leer y guardar lo encontrado (COALESCE: no pisar lo que una persona ya escribió)
    try {
      const contenido = await this.storage.obtener(trabajo.object_key);
      const { campos } = await this.lectura.leerCampos(contenido, trabajo.mime_type);
      await this.dataSource.query(
        `UPDATE documentos
            SET estado_lectura = 'LEIDO',
                leido_en = now(),
                numero_documento = COALESCE(numero_documento, $2),
                rtn = COALESCE(rtn, $3),
                nombre_tercero = COALESCE(nombre_tercero, $4),
                fecha_documento = COALESCE(fecha_documento, $5::date)
          WHERE id = $1`,
        [
          trabajo.id,
          campos.numeroDocumento ?? null,
          campos.rtn ?? null,
          campos.nombre ?? null,
          campos.fechaDocumento ?? null,
        ],
      );
    } catch (e) {
    // Un archivo danado no se arregla reintentando: va directo a ERROR
      const permanente = (e as Error).name === 'InvalidPDFException';
      const final = permanente || trabajo.intentos_lectura >= MAX_INTENTOS;
      await this.dataSource.query(`UPDATE documentos SET estado_lectura = $2 WHERE id = $1`, [
        trabajo.id,
        final ? 'ERROR' : 'PENDIENTE',
      ]);
      // Solo el id y el tipo de error: nunca el contenido del documento
      this.log.warn(
        `No se pudo leer el documento ${trabajo.id} (intento ${trabajo.intentos_lectura}): ${(e as Error).name}`,
      );
    }
    return true;
  }
}