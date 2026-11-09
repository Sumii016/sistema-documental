import { Injectable } from '@nestjs/common';
import { interpretarDocumento, type ResultadoLectura } from './lector-documentos';
import { OcrService } from './ocr.service';
import { extraerTextoPdf, renderizarPaginas } from './texto-pdf';

const MIN_CARACTERES = 20; // menos que esto: el PDF no trae texto (es un escaneo)
const MAX_PAGINAS_OCR = 3;

/**
 * Lee CUALQUIER documento y sugiere número, RTN, nombre y fecha:
 *  - PDF con texto (SAP, Odoo)  -> pdfjs, rápido y exacto
 *  - PDF escaneado              -> cada página a imagen -> OCR
 *  - PNG / JPEG                 -> OCR
 * El texto son datos de clientes: NUNCA se escribe en los logs.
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
    return ''; // Excel u otros: no aplica
  }

  async leerCampos(contenido: Buffer, mime: string): Promise<ResultadoLectura> {
    return interpretarDocumento(await this.leerTexto(contenido, mime));
  }
}