import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createWorker, type Worker } from 'tesseract.js';

const TIEMPO_MAXIMO_MS = 60_000; // por imagen

/**
 * Carpeta con el modelo de español (spa.traineddata.gz).
 * Viene en el paquete @tesseract.js-data/spa: así el servidor NO descarga nada de internet
 * y los documentos nunca salen de la empresa.
 */
function carpetaIdiomas(): string {
  return (
    process.env.OCR_IDIOMAS_DIR ??
    join(process.cwd(), 'node_modules', '@tesseract.js-data', 'spa', '4.0.0_best_int')
  );
}

/** OCR: reconoce las letras de una imagen. Un solo "trabajador" que se reutiliza. */
@Injectable()
export class OcrService implements OnModuleDestroy {
  private readonly log = new Logger(OcrService.name);
  private trabajador?: Promise<Worker>;

  private obtenerTrabajador(): Promise<Worker> {
    // Se crea la primera vez que se necesita (tarda 1-2 s en cargar el modelo)
    this.trabajador ??= createWorker('spa', 1, {
      langPath: carpetaIdiomas(),
      cacheMethod: 'none', // no escribir en disco (el contenedor es de solo lectura)
      gzip: true,
    }).catch((e: unknown) => {
      this.trabajador = undefined; // la próxima vez se intenta de nuevo
      throw e;
    });
    return this.trabajador;
  }

  async reconocer(imagen: Buffer): Promise<string> {
    const trabajador = await this.obtenerTrabajador();
    let temporizador: NodeJS.Timeout | undefined;
    try {
      const resultado = await Promise.race([
        trabajador.recognize(imagen),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => rechazar(new Error('OCR: tiempo agotado')), TIEMPO_MAXIMO_MS);
        }),
      ]);
      return resultado.data.text;
    } catch (e) {
      // Si se trabó, se descarta el trabajador y se crea uno nuevo la próxima vez
      await this.cerrar();
      throw e;
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async cerrar() {
    const actual = this.trabajador;
    this.trabajador = undefined;
    if (actual) {
      try {
        await (await actual).terminate();
      } catch {
        this.log.warn('No se pudo cerrar el trabajador de OCR');
      }
    }
  }

  onModuleDestroy() {
    return this.cerrar();
  }
}