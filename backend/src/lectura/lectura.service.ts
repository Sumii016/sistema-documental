import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { DatosExtra } from '../tipos-documento/campos';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { extraerCampos, sugerirPorPistas } from './campos-configurados';
import { EtiquetasLecturaService } from './etiquetas-lectura.service';
import { interpretarDocumento, type ResultadoLectura } from './lector-documentos';
import { interpretarFacturaCliente } from './lector-factura-cliente';
import { OcrService } from './ocr.service';
import { extraerTextoPdf, renderizarPaginas } from './texto-pdf';
import { clasificarFactura, FACTURA_CLIENTE, type Sugerencia } from './clasificador';

const MIN_CARACTERES = 20; // menos que esto: el pdf no trae texto (es un escaneo)
const MAX_PAGINAS_OCR = 3;

/**
 * lo leido + el submodulo que el sistema sugiere + los campos propios de ese submódulo
 * (datos: lo que encontró de los campos que configuró el ADMIN)
 */
export type LecturaConSugerencia = ResultadoLectura & { sugerencia?: Sugerencia; datos: DatosExtra };

/**
 * lee CUALQUIER documento y sugiere numero, RTN, nombre y fecha:
 *  - PDF con texto (SAP, Odoo)  -> pdfjs, rapido y exacto
 *  - PDF escaneado              -> cada pagina a imagen -> OCR
 *  - PNG / JPEG                 -> OCR
 * segun el submodulo (tipo) usa el lector exacto o el generico
 * el texto son datos de clientes: NUNCA se escribe en los logs
 */
@Injectable()
export class LecturaService {
  constructor(
    private readonly ocr: OcrService,
    @InjectRepository(TipoDocumento) private readonly tipos: Repository<TipoDocumento>,
    private readonly etiquetas: EtiquetasLecturaService,
  ) {}

  async leerTexto(contenido: Buffer, mime: string): Promise<string> {
    if (mime === 'application/pdf') {
      const texto = await extraerTextoPdf(contenido);
      if (texto.replace(/\s/g, '').length >= MIN_CARACTERES) return texto;

      const textos: string[] = [];
      for (const pagina of await renderizarPaginas(contenido, MAX_PAGINAS_OCR)) {
        textos.push(await this.ocr.reconocer(pagina));
      }
      return textos.join('\n');
    }
    if (mime === 'image/png' || mime === 'image/jpeg') {
      return this.ocr.reconocer(contenido);
    }
    return ''; // excel u otros: no aplica
  }

  /** @param tipo codigo del submodulo (FAC, FPR…). Sin tipo: lector generico */
  async leerCampos(contenido: Buffer, mime: string, tipo?: string): Promise<LecturaConSugerencia> {
    const texto = await this.leerTexto(contenido, mime);
    // EMPRESA_RTN: el RTN de la empresa (en .env) nunca se toma como RTN del cliente o proveedor
    const rtnPropio = process.env.EMPRESA_RTN;
    // submódulos activos con su configuración (campos y pistas que definió el ADMIN)
    const activos = await this.tipos.find({ where: { activo: true } });
    // 1. facturas: su clasificador exacto. 2. lo demás: las pistas de cada submódulo
    const sugerencia = clasificarFactura(texto, { rtnPropio }) ?? sugerirPorPistas(texto, activos);
    const tipoUsado = tipo ?? sugerencia?.tipo; // sin submodulo elegido: se usa el sugerido
    const campos = activos.find((t) => t.codigo === tipoUsado)?.campos ?? [];
    const datos = extraerCampos(texto, campos);

    if (tipoUsado === FACTURA_CLIENTE) {
      const exacto = interpretarFacturaCliente(texto, { rtnPropio });
      // si el formato no coincide (otra factura subida aqui por error), se usa el generico
      if (exacto.campos.numeroDocumento) return { ...exacto, sugerencia, datos };
    }
    const generico = interpretarDocumento(texto, {
      rtnPropio,
      // EMPRESA_NOMBRE: el nombre de la empresa (en .env) nunca se toma como cliente o proveedor
      nombrePropio: process.env.EMPRESA_NOMBRE,
      // las etiquetas extra de Admin -> Lectura (valen para todos los documentos)
      etiquetas: await this.etiquetas.obtener(),
    });
    // si no se pudo clasificar pero el lector generico encontro un numero de factura del SAR
    // (tolera el "ruido" del OCR), es una factura que no emitio la empresa: de proveedor
    const sugerenciaFinal =
      sugerencia ??
      (/^\d{3}-?\d{3}-?\d{2}-\d{8}$/.test(generico.campos.numeroDocumento ?? '')
        ? { tipo: 'FPR', motivo: 'tiene número de factura del SAR y no la emitió la empresa' }
        : undefined);
    return { ...generico, sugerencia: sugerenciaFinal, datos };
  }
}