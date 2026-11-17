import { useEffect, useState, type ReactNode } from 'react';
import { Folder, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ErrorApi } from '@/api';
import { fechaHora } from '@/lib/formato';


// Igual que PAPELERA_DIAS del backend (si lo cambias allá, cámbialo aquí también)
const DIAS_PAPELERA = 30;

function diasRestantes(eliminadoEn: string): number {
  const pasaron = (Date.now() - new Date(eliminadoEn).getTime()) / (24 * 60 * 60 * 1000);
  return Math.max(0, Math.ceil(DIAS_PAPELERA - pasaron));
}

interface CarpetaBorrada {
  id: string;
  nombre: string;
  departamento: string;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

interface DocumentoBorrado {
  id: string;
  nombreOriginal: string;
  departamento: string;
  carpeta: string | null;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

interface Estado {
  version: number;
  carpetas: CarpetaBorrada[];
  documentos: DocumentoBorrado[];
}

type Tipo = 'carpetas' | 'documentos';

// componentes fuera de papelera: asi React no los vuelve a crear en cada render
function Fila({ id, tipo, nombre, lugar, eliminadoEn, eliminadoPor, ocupado, alRestaurar }: {
  id: string;
  tipo: Tipo;
  nombre: string;
  lugar: string;
  eliminadoEn: string;
  eliminadoPor: string | null;
  ocupado: boolean;
  alRestaurar: (tipo: Tipo, id: string, nombre: string) => void;
}) {
  return (
    <TableRow>
      <TableCell className="px-4 font-medium">
        <span className="flex items-center gap-2">
          {tipo === 'carpetas' && <Folder className="size-4 text-amber-600" aria-hidden="true" />}
          {nombre}
        </span>
      </TableCell>
      <TableCell className="text-muted-foreground">{lugar}</TableCell>
      <TableCell className="text-muted-foreground">
        {fechaHora(eliminadoEn)}
        {eliminadoPor && <div className="text-xs">por {eliminadoPor}</div>}
        <div className={`text-xs ${diasRestantes(eliminadoEn) <= 5 ? 'font-medium text-red-600' : ''}`}>
          Quedan {diasRestantes(eliminadoEn)} día(s) para restaurar
        </div>
      </TableCell>
      <TableCell className="pr-4 text-right">
        <Button size="sm" variant="outline" disabled={ocupado} onClick={() => alRestaurar(tipo, id, nombre)}>
          <RotateCcw aria-hidden="true" />
          Restaurar
        </Button>
      </TableCell>
    </TableRow>
  );
}

function Seccion({ titulo, cargando, vacio, children }: {
  titulo: string;
  cargando: boolean;
  vacio: boolean;
  children: ReactNode;
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="py-4">
        <CardTitle className="font-display text-xl">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Nombre</TableHead>
              <TableHead>Dónde estaba</TableHead>
              <TableHead>Enviado a la papelera</TableHead>
              <TableHead className="w-32"><span className="sr-only">Restaurar</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando ? (
              <TableRow><TableCell colSpan={4} className="px-4"><Skeleton className="h-6 w-full" /></TableCell></TableRow>
            ) : vacio ? (
              <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Vacío.</TableCell></TableRow>
            ) : (
              children
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default function Papelera() {
  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [restaurando, setRestaurando] = useState<string | null>(null);
  const cargando = estado?.version !== version;

  useEffect(() => {
    let vigente = true;
    Promise.all([
      api<CarpetaBorrada[]>('/carpetas/papelera'),
      api<DocumentoBorrado[]>('/documentos/papelera'),
    ])
      .then(([carpetas, documentos]) => vigente && setEstado({ version, carpetas, documentos }))
      .catch(() => {
        if (vigente) {
          setEstado({ version, carpetas: [], documentos: [] });
          toast.error('No se pudo cargar la papelera.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [version]);

  async function restaurar(tipo: Tipo, id: string, nombre: string) {
    setRestaurando(id);
    try {
      const r = await api<{ carpetas?: number; documentos?: number }>(`/${tipo}/${id}/restaurar`, { method: 'POST' });
      toast.success(
        tipo === 'carpetas'
          ? `"${nombre}" restaurada con ${(r.carpetas ?? 1) - 1} subcarpeta(s) y ${r.documentos ?? 0} documento(s).`
          : `"${nombre}" restaurado.`,
      );
      setVersion((v) => v + 1);
    } catch (err) {
      // 409: su carpeta de arriba esta borrada, o ya hay otra con ese nombre
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo restaurar.');
    } finally {
      setRestaurando(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Papelera</h1>
        <p className="text-muted-foreground">
          Lo que los jefes mandaron a la papelera. Al restaurar una carpeta vuelve todo lo que se borró con ella.
          Después de {DIAS_PAPELERA} días ya no se muestra aquí ni se puede restaurar (pero no se borra del sistema).
        </p>
      </div>

      <Seccion titulo="Carpetas" cargando={cargando} vacio={!estado?.carpetas.length}>
        {estado?.carpetas.map((c) => (
          <Fila key={c.id} id={c.id} tipo="carpetas" nombre={c.nombre} lugar={c.departamento} eliminadoEn={c.eliminadoEn} eliminadoPor={c.eliminadoPor} ocupado={restaurando === c.id} alRestaurar={restaurar} />
        ))}
      </Seccion>

      <Seccion titulo="Documentos sueltos" cargando={cargando} vacio={!estado?.documentos.length}>
        {estado?.documentos.map((d) => (
          <Fila
            key={d.id}
            id={d.id}
            tipo="documentos"
            nombre={d.nombreOriginal}
            lugar={d.carpeta ? `${d.departamento} › ${d.carpeta}` : d.departamento}
            eliminadoEn={d.eliminadoEn}
            eliminadoPor={d.eliminadoPor}
            ocupado={restaurando === d.id}
            alRestaurar={restaurar}
          />
        ))}
      </Seccion>
    </div>
  );
}