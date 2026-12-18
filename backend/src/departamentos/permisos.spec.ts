import { tienePermiso } from './permisos';

const usuario = { esJefe: false, puedeSubir: true, puedeDescargar: true, puedeCrearCarpetas: false, puedeAprobar: false };
const jefe = { esJefe: true, puedeSubir: false, puedeDescargar: false, puedeCrearCarpetas: false, puedeAprobar: false };

describe('tienePermiso', () => {
  it('cualquier miembro puede ver', () => {
    expect(tienePermiso({ ...usuario, puedeSubir: false, puedeDescargar: false }, 'ver')).toBe(true);
  });

  it('respeta lo que el jefe permitió', () => {
    expect(tienePermiso(usuario, 'subir')).toBe(true);
    expect(tienePermiso(usuario, 'crearCarpetas')).toBe(false);
    expect(tienePermiso({ ...usuario, puedeDescargar: false }, 'descargar')).toBe(false);
    expect(tienePermiso(usuario, 'aprobar')).toBe(false);
    expect(tienePermiso({ ...usuario, puedeAprobar: true }, 'aprobar')).toBe(true);
  });

  it('un usuario normal nunca administra', () => {
    expect(tienePermiso({ ...usuario, puedeCrearCarpetas: true }, 'administrar')).toBe(false);
  });

  it('el jefe puede todo aunque sus casillas estén apagadas', () => {
    for (const p of ['ver', 'subir', 'descargar', 'crearCarpetas', 'aprobar', 'administrar'] as const) {
      expect(tienePermiso(jefe, p)).toBe(true);
    }
  });
});