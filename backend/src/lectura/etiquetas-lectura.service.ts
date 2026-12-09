import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { type EtiquetasLectura, SIN_ETIQUETAS } from './etiquetas';

const CLAVE = 'etiquetas_lectura';
/** se guarda en memoria unos segundos: la cola de lectura lee muchos documentos seguidos */
const VIGENCIA_MS = 30_000;

/** Las etiquetas extra (Admin -> Lectura) con las que se leen TODOS los documentos */
@Injectable()
export class EtiquetasLecturaService {
  private cache?: { valor: EtiquetasLectura; hasta: number };

  constructor(private readonly dataSource: DataSource) {}

  async obtener(): Promise<EtiquetasLectura> {
    if (this.cache && this.cache.hasta > Date.now()) return this.cache.valor;
    const [fila] = (await this.dataSource.query(`SELECT valor FROM ajustes WHERE clave = $1`, [CLAVE])) as {
      valor: Partial<EtiquetasLectura>;
    }[];
    const valor: EtiquetasLectura = {
      nombre: fila?.valor.nombre ?? SIN_ETIQUETAS.nombre,
      numero: fila?.valor.numero ?? SIN_ETIQUETAS.numero,
      fecha: fila?.valor.fecha ?? SIN_ETIQUETAS.fecha,
    };
    this.cache = { valor, hasta: Date.now() + VIGENCIA_MS };
    return valor;
  }

  async guardar(etiquetas: EtiquetasLectura, usuarioId: string): Promise<EtiquetasLectura> {
    const limpio: EtiquetasLectura = {
      nombre: [...new Set(etiquetas.nombre)],
      numero: [...new Set(etiquetas.numero)],
      fecha: [...new Set(etiquetas.fecha)],
    };
    await this.dataSource.query(
      `INSERT INTO ajustes (clave, valor, actualizado_en, actualizado_por) VALUES ($1, $2::jsonb, now(), $3)
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now(), actualizado_por = EXCLUDED.actualizado_por`,
      [CLAVE, JSON.stringify(limpio), usuarioId],
    );
    this.cache = undefined; // la próxima lectura ya usa las nuevas
    return limpio;
  }
}
