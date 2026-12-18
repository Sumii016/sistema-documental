import { validateSync } from 'class-validator';
import { EsFecha } from './es-fecha';

class Prueba {
  @EsFecha()
  fecha: unknown;
}

const vale = (fecha: unknown) => validateSync(Object.assign(new Prueba(), { fecha })).length === 0;

describe('EsFecha', () => {
  it.each(['2026-11-02', '2028-02-29'])('acepta %s', (f) => expect(vale(f)).toBe(true));

  it.each(['2026-02-31', '2026-02-29', '2026-13-01', '0000-01-01', '2026-10', '2026/10/01', '2026-10-01T10:00:00Z', '', 20261001, ['2026-10-01']])(
    'rechaza %p',
    (f) => expect(vale(f)).toBe(false),
  );
});
