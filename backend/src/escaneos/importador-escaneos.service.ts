import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, readdir, readFile, rename, stat, unlink } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { Repository } from 'typeorm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { MAX_BYTES } from '../comun/archivos';
import { DocumentosService } from '../documentos/documentos.service';
import { FuenteEscaneo } from './fuente-escaneo.entity';

const CADA_MS = 60_000; // cada cuánto revisa las carpetas
const QUIETO_MS = 30_000; // un archivo que cambió hace menos de 30 s: la impresora todavía lo está escribiendo
const MAX_POR_VUELTA = 50; // por impresora y por vuelta: no satura la lectura OCR
const EXTENSIONES = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

/** Lo que no se pudo guardar se aparta aquí (dentro de la carpeta de la impresora) para que TI lo revise */
const REPETIDOS = '_repetidos';
const RECHAZADOS = '_rechazados';

/**
 * Revisa cada minuto la carpeta de cada impresora (ESCANEOS_CARPETA\<subcarpeta>) y guarda
 * lo que encuentre POR APROBAR en el departamento de esa impresora. El archivo se quita de la carpeta
 * después de guardarlo: no quedan copias sueltas en el servidor.
 * Sin ESCANEOS_CARPETA en la configuración, no hace nada.
 */
@Injectable()
export class ImportadorEscaneosService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(ImportadorEscaneosService.name);
  private temporizador?: NodeJS.Timeout;
  private ocupado = false;
  private base?: string;

  constructor(
    @InjectRepository(FuenteEscaneo) private readonly fuentes: Repository<FuenteEscaneo>,
    private readonly documentos: DocumentosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  onApplicationBootstrap() {
    const carpeta = process.env.ESCANEOS_CARPETA?.trim();
    if (!carpeta) {
      this.log.log('Escaneos desactivados (sin ESCANEOS_CARPETA)');
      return;
    }
    this.base = resolve(carpeta);
    this.temporizador = setInterval(() => void this.revisar(), CADA_MS);
  }

  onModuleDestroy() {
    clearInterval(this.temporizador);
  }

  /** una vuelta por todas las impresoras activas; si la anterior no terminó, no empieza otra */
  async revisar(): Promise<void> {
    if (this.ocupado || !this.base) return;
    this.ocupado = true;
    try {
      for (const fuente of await this.fuentes.findBy({ activo: true })) {
        await this.revisarFuente(this.base, fuente).catch((e: Error) =>
          this.log.error(`Falla revisando la impresora ${fuente.id}: ${e.name}`),
        );
      }
    } catch (e) {
      // sin esto, una falla de la base de datos cerraría la API (promesa sin atender)
      this.log.error(`Falla revisando los escaneos: ${(e as Error).name}`);
    } finally {
      this.ocupado = false;
    }
  }

  private async revisarFuente(base: string, fuente: FuenteEscaneo) {
    const carpeta = resolve(base, fuente.subcarpeta);
    // seguridad: nunca fuera de la carpeta de escaneos (la subcarpeta ya se valida, esto es la segunda capa)
    if (!carpeta.startsWith(base + sep)) return;

    let entradas;
    try {
      entradas = await readdir(carpeta, { withFileTypes: true });
    } catch {
      return; // todavía no existe la carpeta (la impresora no ha escaneado nada)
    }

    let recibidos = 0;
    const ahora = Date.now();
    for (const e of entradas) {
      if (recibidos >= MAX_POR_VUELTA) break;
      try {
        if (!e.isFile()) continue; // ni carpetas ni accesos directos
        const ruta = join(carpeta, e.name);
        const ext = extname(e.name).toLowerCase();
        const info = await stat(ruta).catch(() => null);
        if (!info || ahora - info.mtimeMs < QUIETO_MS) continue; // todavía se está escribiendo

        if (!EXTENSIONES.has(ext) || info.size === 0 || info.size > MAX_BYTES) {
          await this.apartar(carpeta, ruta, RECHAZADOS);
          continue;
        }

        const contenido = await readFile(ruta);
        const r = await this.documentos.importarEscaneo(contenido, e.name, {
          departamentoId: fuente.departamentoId,
          carpetaId: fuente.carpetaId,
          origen: fuente.subcarpeta,
        });

        if (r.estado === 'SUBIDO') {
          await this.auditoria.registrar(
            { usuario: `escaner:${fuente.subcarpeta}`, ip: null, idPeticion: null },
            {
              accion: 'DOCUMENTO_SUBIDO',
              entidad: 'documento',
              entidadId: r.documento.id,
              detalle: {
                nombre: r.documento.nombreOriginal,
                departamento: r.documento.departamento,
                aprobacion: r.documento.estadoAprobacion,
                escaner: fuente.nombre,
              },
            },
          );
          await unlink(ruta); // ya está guardado en el SGD
          await this.fuentes.update({ id: fuente.id }, { ultimoRecibidoEn: new Date() });
          recibidos++;
        } else {
          await this.apartar(carpeta, ruta, r.estado === 'REPETIDO' ? REPETIDOS : RECHAZADOS);
        }
      } catch (err) {
        // un archivo con problema no detiene a los demás: se intenta otra vez en la próxima vuelta
        this.log.error(`No se pudo importar un escaneo de la impresora ${fuente.id}: ${(err as Error).name}`);
      }
    }
    if (recibidos > 0) this.log.log(`Impresora ${fuente.id}: ${recibidos} escaneo(s) recibidos`);
  }

  /** mueve el archivo a _repetidos o _rechazados (con la hora, para no pisar otro con el mismo nombre) */
  private async apartar(carpeta: string, ruta: string, destino: string) {
    const dir = join(carpeta, destino);
    await mkdir(dir, { recursive: true });
    const marca = new Date().toISOString().replace(/[:.]/g, '-');
    await rename(ruta, join(dir, `${marca}_${basename(ruta)}`)).catch(() => undefined);
  }
}
