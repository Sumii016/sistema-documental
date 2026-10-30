import { useEffect, useState } from 'react';

// muestra un escaneo PNG o JPEG con las mismas restricciones que el visor PDF
export default function VisorImagen({ datos, tipo }: { datos: ArrayBuffer; tipo: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(new Blob([datos], { type: tipo }));
    setUrl(u);
    return () => URL.revokeObjectURL(u); // libera la memoria al salir
  }, [datos, tipo]);

  return (
    <>
      <div
        className="max-h-[75vh] select-none overflow-auto rounded-lg border bg-muted/50 print:hidden"
        onContextMenu={(e) => e.preventDefault()}
      >
        {url && <img src={url} alt="Documento escaneado" draggable={false} className="w-full" />}
      </div>
      <p className="hidden print:block">
        La impresión de documentos está deshabilitada. Si tienes permiso, usa "Descargar".
      </p>
    </>
  );
}