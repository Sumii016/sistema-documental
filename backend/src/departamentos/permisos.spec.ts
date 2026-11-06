import { tienePermiso } from './permisos';

const usuario = { esJefe: false, puedeSubir: true, puedeDescargar: true, puedeCrearCarpetas: false };
const jefe = { esJefe: true, puedeSubir: false, puedeDescargar: false, puedeCrearCarpetas: false };

describe('tienePermiso', () => {
  it('cualquier miembro puede ver', () => {
    expect(tienePermiso({ ...usuario, puedeSubir: false, puedeDescargar: false }, 'ver')).toBe(true);
  });

  it('respeta lo que el jefe permitió', () => {
    expect(tienePermiso(usuario, 'subir')).toBe(true);
    expect(tienePermiso(usuario, 'crearCarpetas')).toBe(false);
    expect(tienePermiso({ ...usuario, puedeDescargar: false }, 'descargar')).toBe(false);
  });

  it('un usuario normal nunca administra', () => {
    expect(tienePermiso({ ...usuario, puedeCrearCarpetas: true }, 'administrar')).toBe(false);
  });

  it('el jefe puede todo aunque sus casillas estén apagadas', () => {
    for (const p of ['ver', 'subir', 'descargar', 'crearCarpetas', 'administrar'] as const) {
      expect(tienePermiso(jefe, p)).toBe(true);
    }
  });
});