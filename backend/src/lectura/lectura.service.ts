import { Injectable } from '@nestjs/common';
import { interpretarDocumento, type ResultadoLectura } from './lector-documentos';
import { interpretarFacturaCliente } from './lector-factura-cliente';
import { OcrService } from './ocr.service';
import { extraerTextoPdf, renderizarPaginas } from './texto-pdf';
import { clasificarFactura, FACTURA_CLIENTE, type Sugerencia } from './clasificador';

const MIN_CARACTERES = 20; // menos que esto: el pdf no trae texto (es un escaneo)
const MAX_PAGINAS_OCR = 3;

/** lo leido + el submodulo que el sistema sugiere (si parece factura) */
export type LecturaConSugerencia = ResultadoLectura & { sugerencia?: Sugerencia };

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
  constructor(private readonly ocr: OcrService) {}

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
    const sugerencia = clasificarFactura(texto, { rtnPropio});
    const tipoUsado = tipo ?? sugerencia?.tipo; // sin submodulo elegido: se usa el sugerido

    if (tipoUsado === FACTURA_CLIENTE) {
      const exacto = interpretarFacturaCliente(texto, { rtnPropio });
      // si el formato no coincide (otra factura subida aqui por error), se usa el generico
      if (exacto.campos.numeroDocumento) return { ...exacto, sugerencia };
    }
    const generico = interpretarDocumento(texto, { rtnPropio });
    // si no se pudo clasificar pero el lector generico encontro un numero de factura del SAR
    // (tolera el "ruido" del OCR), es una factura que no emitio la empresa: de proveedor
    const sugerenciaFinal =
      sugerencia ??
      (/^\d{3}-\d{3}-\d{2}-\d{8}$/.test(generico.campos.numeroDocumento ?? '')
        ? { tipo: 'FPR', motivo: 'tiene número de factura del SAR y no la emitió la empresa' }
        : undefined);
    return { ...generico, sugerencia: sugerenciaFinal };
  }
}