import type { CampoDefinido } from '../tipos-documento/campos';
import { extraerCampos, sugerirPorPistas } from './campos-configurados';

const CONTRATO = [
  'CONTRATO DE ARRENDAMIENTO',
  'Contrato No.:  C-2026-045        Fecha de firma: 15/03/2026',
  'Entre las partes: INMOBILIARIA FICTICIA S.A.',
  'RTN del arrendador: 0801-1999-000303',
  'CLÁUSULA PRIMERA. Objeto',
  'Monto mensual:   L 12,500.00',
].join('\n');

const EXPEDIENTE = ['EXPEDIENTE N° EXP-88', 'Folio 12', 'Asunto: Reclamo de garantía'].join('\n');

const TIPOS = [
  { codigo: 'CON', nombre: 'Contratos', pistas: ['contrato de', 'las partes', 'cláusula'] },
  { codigo: 'EXP', nombre: 'Expedientes', pistas: ['EXPEDIENTE', 'folio'] },
];

const CAMPOS: CampoDefinido[] = [
  { clave: 'numero_contrato', etiqueta: 'No. de contrato', tipo: 'texto', obligatorio: true, comoAparece: ['Contrato No.'] },
  { clave: 'fecha_firma', etiqueta: 'Fecha de firma', tipo: 'fecha', obligatorio: false, comoAparece: ['Fecha de firma'] },
  { clave: 'rtn_arrendador', etiqueta: 'RTN arrendador', tipo: 'rtn', obligatorio: false, comoAparece: ['RTN del arrendador'] },
  { clave: 'monto', etiqueta: 'Monto', tipo: 'numero', obligatorio: false, comoAparece: ['Monto mensual', 'Monto'] },
  { clave: 'vence', etiqueta: 'Vence', tipo: 'fecha', obligatorio: false, comoAparece: ['Vencimiento'] },
];

describe('sugerirPorPistas', () => {
  it('reconoce un contrato (sin importar tildes ni mayúsculas)', () => {
    const s = sugerirPorPistas(CONTRATO, TIPOS);
    expect(s?.tipo).toBe('CON');
    expect(s?.motivo).toContain('3 de 3');
  });

  it('reconoce un expediente', () => {
    expect(sugerirPorPistas(EXPEDIENTE, TIPOS)?.tipo).toBe('EXP');
  });

  it('con una sola pista de varias no sugiere nada', () => {
    expect(sugerirPorPistas('Este es un contrato de algo', TIPOS)).toBeUndefined();
  });
});

describe('extraerCampos', () => {
  it('encuentra cada campo por cómo aparece en el papel y lo deja en su formato', () => {
    expect(extraerCampos(CONTRATO, CAMPOS)).toEqual({
      numero_contrato: 'C-2026-045',
      fecha_firma: '2026-03-15',
      rtn_arrendador: '08011999000303',
      monto: '12500.00',
    });
  });

  it('la etiqueta debe ser una palabra completa: "Folio" no se toma de "Portafolio"', () => {
    const folio: CampoDefinido = { clave: 'folio', etiqueta: 'Folio', tipo: 'texto', obligatorio: false, comoAparece: ['Folio'] };
    expect(extraerCampos('Portafolio 999 ABC\nFolio: 123', [folio])).toEqual({ folio: '123' });
  });

  it('si el valor está en la línea siguiente, lo toma de ahí', () => {
    const texto = 'Contrato No.\nC-2026-099';
    expect(extraerCampos(texto, CAMPOS).numero_contrato).toBe('C-2026-099');
  });
});
