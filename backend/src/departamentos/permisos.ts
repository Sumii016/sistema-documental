import type { UsuarioDepartamento } from "./usuario-departamento.entity";

export type Permiso = 'ver' | 'subir' | 'descargar' | 'crearCarpetas' | 'aprobar' | 'administrar';

type Membresia = Pick<
UsuarioDepartamento,
'esJefe' | 'puedeSubir' | 'puedeDescargar' | 'puedeCrearCarpetas' | 'puedeAprobar'
>;

/** lo que el jefe le permitio alcanza para esta accion? */
export function tienePermiso(m: Membresia, permiso: Permiso): boolean {
    if (m.esJefe) return true; // el jefe puede todo en su departamento
    switch (permiso) {
        case 'ver':
            return true; // pertenecer al departamento basta para ver y buscar
        case 'subir':
            return m.puedeSubir;
        case 'descargar':
            return m.puedeDescargar;
        case 'crearCarpetas':
            return m.puedeCrearCarpetas;
        case 'aprobar':
            return m.puedeAprobar; // revisar documentos y permisos de edición, como el jefe
        case 'administrar':
            return false; // borrar, renombrar, dar permisos: solo jefen o admin
    }
}