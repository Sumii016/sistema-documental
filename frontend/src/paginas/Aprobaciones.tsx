import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Eye, Inbox, Pencil, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import DialogoTexto from '@/componentes/DialogoTexto';
import EstadoAprobacion from '@/componentes/EstadoAprobacion';
import { MosaicoArchivo } from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { avisarAprobaciones, ESTADO_SOLICITUD } from '@/lib/documentos';
import { fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type {
  DocumentoPorAprobar, MiDocumentoEnviado, MiSolicitud, SolicitudPorAprobar,
} from '@/tipos';

interface Bandeja {
  documentos: DocumentoPorAprobar[];
  solicitudes: SolicitudPorAprobar[];
}

interface Mias {
  documentos: MiDocumentoEnviado[];
  solicitudes: MiSolicitud[];
}

interface Estado {
  version: number;
  bandeja: Bandeja | null; // null = no es jefe de ningún departamento
  mias: Mias;
}

// a quién se rechaza: un documento subido o una solicitud de edición
type Rechazo = { tipo: 'documento' | 'solicitud'; id: string; nombre: string } | null;

const ENCABEZADO = 'text-[11px] font-bold uppercase tracking-wider text-marca-900';

// ---- Piezas (fuera del componente principal: no se recrean en cada render) ----

function Seccion({ titulo, descripcion, columnas, cargando, vacio, textoVacio, encabezados, children }: {
  titulo: string;
  descripcion: string;
  columnas: number;
  cargando: boolean;
  vacio: boolean;
  textoVacio: string;
  encabezados: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="py-4">
        <CardTitle className="font-display text-xl">{titulo}</CardTitle>
        <CardDescription>{descripcion}</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader className="sgd-table-header">
            <TableRow className="hover:bg-transparent">{encabezados}</TableRow>
          </TableHeader>
          <TableBody>
            {cargando ? (
              <TableRow>
                <TableCell colSpan={columnas} className="px-5">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ) : vacio ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columnas} className="py-10">
                  <div className="flex flex-col items-center gap-2 text-center text-muted-foreground">
                    <Inbox className="size-6" aria-hidden="true" />
                    {textoVacio}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              children
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Etiqueta({ texto, clase }: { texto: string; clase: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${clase}`}>
      {texto}
    </span>
  );
}

// ---- Página ----

/**
 * Aprobaciones:
 *  - Quien aprueba (jefe, permiso "Aprobar" o ADMIN): documentos y solicitudes de SUS departamentos por revisar.
 *  - Todos: lo que yo envié (documentos por aprobar o rechazados, y mis solicitudes de edición).
 * El backend decide quién puede aprobar; aquí solo se muestran los botones.
 */
export default function Aprobaciones() {
  const { departamentos } = useSesion();
  // jefe o con el permiso "Aprobar" en algún departamento (ADMIN llega con todo en todos)
  const esJefe = departamentos.some((d) => d.esJefe || d.puedeAprobar);
  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [rechazo, setRechazo] = useState<Rechazo>(null);
  const cargando = estado?.version !== version;

  useEffect(() => {
    let vigente = true;
    Promise.all([
      esJefe ? api<Bandeja>('/aprobaciones/pendientes') : Promise.resolve(null),
      api<Mias>('/aprobaciones/mias'),
    ])
      .then(([bandeja, mias]) => vigente && setEstado({ version, bandeja, mias }))
      .catch(() => {
        if (vigente) {
          setEstado({ version, bandeja: esJefe ? { documentos: [], solicitudes: [] } : null, mias: { documentos: [], solicitudes: [] } });
          toast.error('No se pudieron cargar las aprobaciones.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [version, esJefe]);

  function recargar() {
    setVersion((v) => v + 1);
    avisarAprobaciones(); // el número del menú también cambia
  }

  async function ejecutar(id: string, ruta: string, metodo: 'PATCH' | 'POST', exito: string, cuerpo?: object) {
    setOcupado(id);
    try {
      await api(ruta, { method: metodo, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
      toast.success(exito);
      setRechazo(null);
      recargar();
    } catch (err) {
      // 409 = otro jefe ya lo revisó: se recarga para verlo como quedó
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo completar la acción.');
      if (err instanceof ErrorApi && err.estado === 409) recargar();
    } finally {
      setOcupado(null);
    }
  }

  const bandeja = estado?.bandeja;
  const mias = estado?.mias;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Aprobaciones</h1>
        <p className="text-muted-foreground">
          {esJefe
            ? 'Revisa los documentos que subió tu equipo y los permisos para editar. Todo queda en el historial.'
            : 'Aquí ves lo que enviaste a tu jefe: documentos por aprobar y permisos para editar.'}
        </p>
      </div>

      {/* ================= Jefe: por revisar ================= */}
      {esJefe && (
        <>
          <Seccion
            titulo="Documentos por aprobar"
            descripcion="Mientras no los apruebes, solo los ven tú y quien los subió."
            columnas={4}
            cargando={cargando}
            vacio={!bandeja?.documentos.length}
            textoVacio="No hay documentos esperando tu aprobación."
            encabezados={
              <>
                <TableHead className={`px-5 ${ENCABEZADO}`}>Documento</TableHead>
                <TableHead className={`hidden md:table-cell ${ENCABEZADO}`}>Ubicación</TableHead>
                <TableHead className={ENCABEZADO}>Subido por</TableHead>
                <TableHead className={`pr-5 text-right ${ENCABEZADO}`}><span className="sr-only">Acciones</span></TableHead>
              </>
            }
          >
            {bandeja?.documentos.map((d) => (
              <TableRow key={d.id} className="sgd-table-row">
                <TableCell className="max-w-[300px] px-5 py-3">
                  <Link to={`/documentos/${d.id}`} className="flex min-w-0 items-center gap-3">
                    <MosaicoArchivo mime={d.mimeType} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-800">{d.numeroDocumento ?? d.nombreOriginal}</span>
                      <span className="block truncate text-xs text-muted-foreground">{d.tipo}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="hidden max-w-[220px] text-muted-foreground md:table-cell">
                  <span className="block truncate">{d.departamento}{d.carpeta && ` › ${d.carpeta}`}</span>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <div className="font-medium text-foreground">{d.subidoPorNombre ?? d.subidoPor}</div>
                  <div className="text-xs">{fechaHora(d.subidoEn)}</div>
                </TableCell>
                <TableCell className="pr-5">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button asChild size="sm" variant="ghost">
                      <Link to={`/documentos/${d.id}`}><Eye aria-hidden="true" />Ver</Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={ocupado === d.id}
                      onClick={() => setRechazo({ tipo: 'documento', id: d.id, nombre: d.numeroDocumento ?? d.nombreOriginal })}
                    >
                      <X aria-hidden="true" />Rechazar
                    </Button>
                    <Button
                      size="sm"
                      disabled={ocupado === d.id}
                      onClick={() => ejecutar(d.id, `/aprobaciones/documentos/${d.id}/aprobar`, 'PATCH', 'Documento aprobado: ya lo ve todo el departamento.')}
                    >
                      <Check aria-hidden="true" />Aprobar
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </Seccion>

          <Seccion
            titulo="Permisos para editar"
            descripcion="Si apruebas, la persona puede editar ese documento UNA sola vez."
            columnas={4}
            cargando={cargando}
            vacio={!bandeja?.solicitudes.length}
            textoVacio="No hay solicitudes de edición pendientes."
            encabezados={
              <>
                <TableHead className={`px-5 ${ENCABEZADO}`}>Documento</TableHead>
                <TableHead className={ENCABEZADO}>Quién y por qué</TableHead>
                <TableHead className={`hidden md:table-cell ${ENCABEZADO}`}>Fecha</TableHead>
                <TableHead className={`pr-5 text-right ${ENCABEZADO}`}><span className="sr-only">Acciones</span></TableHead>
              </>
            }
          >
            {bandeja?.solicitudes.map((s) => (
              <TableRow key={s.id} className="sgd-table-row">
                <TableCell className="max-w-[240px] px-5 py-3">
                  <Link to={`/documentos/${s.documentoId}`} className="block min-w-0">
                    <span className="block truncate font-semibold text-slate-800">{s.nombreOriginal}</span>
                    <span className="block truncate text-xs text-muted-foreground">{s.tipo} · {s.departamento}</span>
                  </Link>
                </TableCell>
                <TableCell className="max-w-[360px]">
                  <div className="font-medium">{s.solicitadoPorNombre}</div>
                  <p className="text-sm whitespace-normal text-muted-foreground">“{s.justificacion}”</p>
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{fechaHora(s.creadoEn)}</TableCell>
                <TableCell className="pr-5">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={ocupado === s.id}
                      onClick={() => setRechazo({ tipo: 'solicitud', id: s.id, nombre: s.nombreOriginal })}
                    >
                      <X aria-hidden="true" />Rechazar
                    </Button>
                    <Button
                      size="sm"
                      disabled={ocupado === s.id}
                      onClick={() => ejecutar(s.id, `/aprobaciones/solicitudes/${s.id}/aprobar`, 'PATCH', `Permiso aprobado. ${s.solicitadoPorNombre} ya puede editar.`)}
                    >
                      <Check aria-hidden="true" />Aprobar
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </Seccion>
        </>
      )}

      {/* ================= Lo que yo envié ================= */}
      <Seccion
        titulo="Mis documentos sin aprobar"
        descripcion="Si tu jefe rechaza uno, verás el motivo. Corrígelo y vuelve a enviarlo."
        columnas={3}
        cargando={cargando}
        vacio={!mias?.documentos.length}
        textoVacio="Todo lo que subiste ya está aprobado."
        encabezados={
          <>
            <TableHead className={`px-5 ${ENCABEZADO}`}>Documento</TableHead>
            <TableHead className={ENCABEZADO}>Estado</TableHead>
            <TableHead className={`pr-5 text-right ${ENCABEZADO}`}><span className="sr-only">Acciones</span></TableHead>
          </>
        }
      >
        {mias?.documentos.map((d) => (
          <TableRow key={d.id} className="sgd-table-row">
            <TableCell className="max-w-[280px] px-5 py-3">
              <Link to={`/documentos/${d.id}`} className="block min-w-0">
                <span className="block truncate font-semibold text-slate-800">{d.nombreOriginal}</span>
                <span className="block truncate text-xs text-muted-foreground">{d.departamento} · {fechaHora(d.subidoEn)}</span>
              </Link>
            </TableCell>
            <TableCell className="max-w-[360px]">
              <EstadoAprobacion estado={d.estadoAprobacion} />
              {d.motivoRechazo && (
                <p className="mt-1 text-sm whitespace-normal text-red-800">Motivo: {d.motivoRechazo}</p>
              )}
            </TableCell>
            <TableCell className="pr-5">
              <div className="flex flex-wrap justify-end gap-2">
                {d.estadoAprobacion === 'RECHAZADO' ? (
                  <>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/documentos/${d.id}`}><Pencil aria-hidden="true" />Corregir</Link>
                    </Button>
                    <Button
                      size="sm"
                      disabled={ocupado === d.id}
                      onClick={() => ejecutar(d.id, `/aprobaciones/documentos/${d.id}/reenviar`, 'POST', 'Enviado otra vez a tu jefe.')}
                    >
                      <Send aria-hidden="true" />Reenviar
                    </Button>
                  </>
                ) : (
                  <Button asChild size="sm" variant="ghost">
                    <Link to={`/documentos/${d.id}`}><Eye aria-hidden="true" />Ver</Link>
                  </Button>
                )}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </Seccion>

      <Seccion
        titulo="Mis permisos para editar"
        descripcion="Las últimas solicitudes que enviaste. Con un permiso aprobado, entra al documento y edítalo."
        columnas={3}
        cargando={cargando}
        vacio={!mias?.solicitudes.length}
        textoVacio="No has pedido permisos para editar."
        encabezados={
          <>
            <TableHead className={`px-5 ${ENCABEZADO}`}>Documento</TableHead>
            <TableHead className={ENCABEZADO}>Justificación</TableHead>
            <TableHead className={`pr-5 ${ENCABEZADO}`}>Estado</TableHead>
          </>
        }
      >
        {mias?.solicitudes.map((s) => (
          <TableRow key={s.id} className="sgd-table-row">
            <TableCell className="max-w-[240px] px-5 py-3">
              <Link to={`/documentos/${s.documentoId}`} className="block min-w-0">
                <span className="block truncate font-semibold text-slate-800">{s.nombreOriginal}</span>
                <span className="block truncate text-xs text-muted-foreground">{s.departamento} · {fechaHora(s.creadoEn)}</span>
              </Link>
            </TableCell>
            <TableCell className="max-w-[360px]">
              <p className="text-sm whitespace-normal text-muted-foreground">“{s.justificacion}”</p>
            </TableCell>
            <TableCell className="pr-5">
              <Etiqueta {...ESTADO_SOLICITUD[s.estado]} />
              {s.motivoRechazo && (
                <p className="mt-1 max-w-[260px] text-sm whitespace-normal text-red-800">Motivo: {s.motivoRechazo}</p>
              )}
            </TableCell>
          </TableRow>
        ))}
      </Seccion>

      {/* Motivo del rechazo (obligatorio) */}
      <DialogoTexto
        key={rechazo?.id ?? 'ninguno'}
        abierto={rechazo !== null}
        titulo={rechazo?.tipo === 'solicitud' ? 'Rechazar permiso de edición' : 'Rechazar documento'}
        descripcion={`"${rechazo?.nombre ?? ''}". La persona verá este motivo.`}
        etiqueta="Motivo del rechazo"
        placeholder="Ej.: La factura está incompleta, falta la segunda página."
        minimo={5}
        textoBoton="Rechazar"
        peligro
        ocupado={rechazo !== null && ocupado === rechazo.id}
        alCerrar={() => setRechazo(null)}
        alConfirmar={(motivo) => {
          if (!rechazo) return;
          const ruta = rechazo.tipo === 'documento'
            ? `/aprobaciones/documentos/${rechazo.id}/rechazar`
            : `/aprobaciones/solicitudes/${rechazo.id}/rechazar`;
          void ejecutar(rechazo.id, ruta, 'PATCH', 'Rechazado. La persona verá el motivo en su página de Aprobaciones.', { motivo });
        }}
      />
    </div>
  );
}