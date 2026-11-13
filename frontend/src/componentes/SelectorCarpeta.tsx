import { useEffect, useState } from 'react';
import { FolderOpen, Home, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ExploradorCarpetas, { pedirContenido, textoRuta } from '@/componentes/ExploradorCarpetas';

interface Elegida {
  clave: string;
  ruta: string | null; // null = no se pudo leer
}

/**
 * Campo "Carpeta" del formulario de subir: muestra la carpeta elegida
 * y abre el explorador para elegir otra. carpetaId vacío = raíz del departamento.
 */
export default function SelectorCarpeta({ id, departamentoId, carpetaId, alCambiar, alConocerRuta }: {
  id?: string;
  departamentoId: string;
  carpetaId: string;
  alCambiar: (carpetaId: string, ruta: string) => void;
  /** avisa el texto de la ruta cuando la carpeta llega ya elegida (por ejemplo, desde la URL) */
  alConocerRuta?: (ruta: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [elegida, setElegida] = useState<Elegida | null>(null);
  const clave = `${departamentoId}:${carpetaId}`;

  // Texto de la carpeta elegida ("2026 › Noviembre › Actas")
  useEffect(() => {
    if (!departamentoId || !carpetaId) return;
    let vigente = true;
    pedirContenido(departamentoId, carpetaId)
      .then((c) => {
        if (!vigente) return;
        const ruta = textoRuta(c.ruta);
        setElegida({ clave, ruta });
        alConocerRuta?.(ruta);
      })
      .catch(() => vigente && setElegida({ clave, ruta: null }));
    return () => {
      vigente = false;
    };
    // alConocerRuta no va en la lista: solo importa cuando cambia la carpeta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, departamentoId, carpetaId]);

  const ruta = elegida?.clave === clave ? elegida.ruta : undefined;

  return (
    <>
      <div className="flex gap-2">
        <Button
          id={id}
          type="button"
          variant="outline"
          className="h-11 min-w-0 flex-1 justify-start font-normal"
          disabled={!departamentoId}
          onClick={() => setAbierto(true)}
        >
          {carpetaId ? (
            <FolderOpen className="text-amber-600" aria-hidden="true" />
          ) : (
            <Home className="text-muted-foreground" aria-hidden="true" />
          )}
          <span className="truncate">
            {!departamentoId
              ? 'Primero elige el departamento'
              : !carpetaId
                ? 'Sin carpeta (raíz del departamento)'
                : ruta === undefined
                  ? 'Cargando…'
                  : (ruta ?? 'Carpeta no disponible')}
          </span>
        </Button>
        {carpetaId && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Quitar carpeta"
            onClick={() => alCambiar('', '')}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      <ExploradorCarpetas
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        departamentoId={departamentoId}
        inicio={carpetaId}
        titulo="Elegir carpeta"
        descripcion='Entra a la carpeta donde va el documento y presiona "Elegir".'
        alElegir={(nuevaId, nuevaRuta) => {
          alCambiar(nuevaId, nuevaRuta);
          setAbierto(false);
        }}
      />
    </>
  );
}