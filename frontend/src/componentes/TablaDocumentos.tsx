import { Link } from 'react-router';
import { Download, Eye, FileImage, FileSpreadsheet, FileText, MoreHorizontal, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TableCell, TableRow } from '@/components/ui/table';
import EstadoLectura from '@/componentes/EstadoLectura';
import { apiArchivo, guardarArchivo } from '@/api';
import { esExcel } from '@/lib/documentos';
import { fecha } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { Documento } from '@/tipos';

export function IconoArchivo({ mime }: { mime: string }) {
  if (esExcel(mime)) return <FileSpreadsheet className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />;
  if (mime.startsWith('image/')) return <FileImage className="size-5 shrink-0 text-sky-700" aria-hidden="true" />;
  return <FileText className="size-5 shrink-0 text-primary" aria-hidden="true" />;
}

/**
 * una fila de documento, los botones dependen de MIS permisos en SU departamento
 * (solo se esconden: el backend vuelve a revisar todo)
 */
export function FilaDocumento({ d, mostrarUbicacion, alEliminar }: {
  d: Documento;
  mostrarUbicacion?: boolean;
  alEliminar?: (d: Documento) => void;
}) {
  const { permisosEn } = useSesion();
  const permisos = permisosEn(d.departamentoId);

  async function descargar() {
    try {
      guardarArchivo(await apiArchivo(`/documentos/${d.id}/descarga`), d.nombreOriginal);
    } catch {
      toast.error('No se pudo descargar el documento.');
    }
  }

  return (
    <TableRow>
      <TableCell className="px-4">
        <Link to={`/documentos/${d.id}`} className="flex min-w-0 items-center gap-2 hover:underline">
          <IconoArchivo mime={d.mimeType} />
          <span className="truncate font-medium">{d.nombreOriginal}</span>
        </Link>
        <span className="pl-7 text-xs text-muted-foreground">{d.tipo}</span>
      </TableCell>
      <TableCell className="tabular-nums">{d.numeroDocumento ?? '—'}</TableCell>
      <TableCell>
        {d.nombre ?? '—'}
        {d.rtn && <div className="text-xs tabular-nums text-muted-foreground">RTN {d.rtn}</div>}
      </TableCell>
      <TableCell className="tabular-nums">{d.fechaDocumento ? fecha(d.fechaDocumento) : '—'}</TableCell>
      {mostrarUbicacion && (
        <TableCell className="text-muted-foreground">
          {d.departamento}
          {d.carpeta && ` › ${d.carpeta}`}
        </TableCell>
      )}
      <TableCell><EstadoLectura estado={d.estadoLectura} /></TableCell>
      <TableCell className="pr-4 text-right">
        {/* modal={false}: asi el menu no bloquea el dialogo de eliminar que se abre despues */}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Acciones de ${d.nombreOriginal}`}>
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link to={`/documentos/${d.id}`}>
                <Eye aria-hidden="true" />
                Ver
              </Link>
            </DropdownMenuItem>
            {permisos?.puedeDescargar && (
              <DropdownMenuItem onSelect={descargar}>
                <Download aria-hidden="true" />
                Descargar
              </DropdownMenuItem>
            )}
            {permisos?.esJefe && alEliminar && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => alEliminar(d)}>
                  <Trash2 aria-hidden="true" />
                  Mandar a la papelera
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}