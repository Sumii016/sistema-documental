import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, CloudDownload, Copy, ExternalLink, FolderOpen, Loader2, Lock, Plug, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import EstadoAprobacion from '@/componentes/EstadoAprobacion';
import { api, ErrorApi } from '@/api';
import { fechaHora } from '@/lib/formato';
import { cn } from '@/lib/utils';
import { arbolActivo, arbolPermitido, pedirArbol, type Arbol } from '@/lib/modulos';
import { useSesion } from '@/sesion';

// "Traer de SAP": la persona elige SIEMPRE el departamento y el submódulo, y escribe el No. SAP.
// Se guarda por aprobar en la carpeta SAP › año › mes de ese departamento.
//  - Facturas Cliente: pasan por la lectura y además guardan los datos de SAP.
//  - Lo demás (proveedores): solo los datos de SAP, sin lectura.
// El backend vuelve a revisar permisos, departamento y submódulo.

const FACTURA_CLIENTE = 'FAC';
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

type EstadoAdjunto = 'IMPORTADO' | 'REPETIDO' | 'RECHAZADO' | 'YA_TRAIDO' | 'ERROR';

interface Resultado {
  docNum: number;
  existe: boolean;
  adjuntos: { archivo: string; estado: EstadoAdjunto; documentoId: string | null }[];
}

/** "Consultar": lo que ya está en el sistema de ese No. SAP (id null = en un departamento ajeno) */
interface Consulta {
  docNum: number;
  documentos: {
    id: string | null;
    archivo: string | null;
    departamento: string | null;
    carpeta: string | null;
    estadoAprobacion: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | null;
    subidoEn: string | null;
  }[];
}

const ESTADOS: Record<EstadoAdjunto, { texto: string; clase: string; Icono: typeof CheckCircle2 }> = {
  IMPORTADO: { texto: 'Traído (por aprobar)', clase: 'text-emerald-700', Icono: CheckCircle2 },
  YA_TRAIDO: { texto: 'Ya se había traído', clase: 'text-muted-foreground', Icono: Copy },
  REPETIDO: { texto: 'Ya estaba en el departamento', clase: 'text-amber-700', Icono: Copy },
  RECHAZADO: { texto: 'No es PDF, imagen ni Excel', clase: 'text-destructive', Icono: XCircle },
  ERROR: { texto: 'SAP no lo entregó; intenta de nuevo', clase: 'text-destructive', Icono: XCircle },
};

export default function TraerDeSap() {
  const { departamentos } = useSesion();
  const permitidos = departamentos.filter((d) => d.puedeSubir && !d.esHistorico);
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [arbol, setArbol] = useState<Arbol | null>(null);
  const [departamentoId, setDepartamentoId] = useState('');
  const [tipo, setTipo] = useState('');
  const [docNum, setDocNum] = useState('');
  const [trayendo, setTrayendo] = useState(false);
  const [segundos, setSegundos] = useState(0); // para que se vea que sigue trabajando
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [consultando, setConsultando] = useState(false);
  const [consulta, setConsulta] = useState<Consulta | null>(null);

  useEffect(() => {
    api<{ conectado: boolean }>('/sap/estado')
      .then((e) => setConectado(e.conectado))
      .catch(() => setConectado(false));
    pedirArbol()
      .then((a) => setArbol(arbolActivo(a)))
      .catch(() => setArbol({ modulos: [], sueltos: [] }));
  }, []);

  useEffect(() => {
    if (!trayendo) return;
    setSegundos(0);
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [trayendo]);

  // submódulos que puedo usar en el departamento elegido
  const opcionesTipo = useMemo(() => {
    if (!arbol || !departamentoId) return [];
    const mio = arbolPermitido(arbol, permitidos.find((d) => d.id === departamentoId)?.tipoIds);
    return [
      ...mio.modulos.flatMap((m) => m.tipos.map((t) => ({ codigo: t.codigo, texto: `${m.nombre} › ${t.nombre}` }))),
      ...mio.sueltos.map((t) => ({ codigo: t.codigo, texto: t.nombre })),
    ];
  }, [arbol, permitidos, departamentoId]);

  const hoy = new Date();
  const carpeta = `SAP › ${hoy.getFullYear()} › ${String(hoy.getMonth() + 1).padStart(2, '0')} - ${MESES[hoy.getMonth()]}`;
  const listo = Boolean(conectado && departamentoId && tipo);

  /** busca en el SGD (no en SAP) si ese No. SAP ya se trajo */
  async function consultar() {
    const numero = Number(docNum.trim());
    if (!Number.isInteger(numero) || numero < 1) return toast.error('Escribe el No. SAP (solo números).');
    setConsultando(true);
    try {
      setConsulta(await api<Consulta>(`/sap/consultar?docNum=${numero}`));
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo consultar.');
    } finally {
      setConsultando(false);
    }
  }

  async function traer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!departamentoId) return toast.error('Elige el departamento.');
    if (!tipo) return toast.error('Elige el submódulo.');
    const numero = Number(docNum.trim());
    if (!Number.isInteger(numero) || numero < 1) return toast.error('Escribe el No. SAP (solo números).');
    setTrayendo(true);
    try {
      const r = await api<Omit<Resultado, 'docNum'>>('/sap/traer', {
        method: 'POST',
        body: JSON.stringify({ docNum: numero, departamentoId, tipo }),
      });
      setResultados((rs) => [{ docNum: numero, ...r }, ...rs.filter((x) => x.docNum !== numero)].slice(0, 10));
      setConsulta(null);
      if (!r.existe) toast.warning(`SAP no tiene una factura con el No. ${numero}.`);
      else if (r.adjuntos.length === 0) toast.info(`La factura ${numero} no tiene adjuntos.`);
      setDocNum('');
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo traer de SAP.');
    } finally {
      setTrayendo(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-3 font-display text-4xl font-bold">
          <Plug className="size-8 text-primary" aria-hidden="true" />
          Traer de SAP
        </h1>
        <p className="text-muted-foreground">
          Elige a dónde van, escribe el <strong>No. SAP</strong> y se traen todos sus adjuntos. Entran{' '}
          <strong>por aprobar</strong>.
        </p>
      </div>

      {conectado === false && (
        <Alert>
          <AlertDescription>La conexión con SAP no está configurada en el servidor (falta SAP_URL). Avísale a TI.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          <form onSubmit={(e) => void traer(e)} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="sap-depto">Departamento</Label>
                <Select
                  value={departamentoId}
                  onValueChange={(v) => {
                    setDepartamentoId(v);
                    setTipo(''); // cada departamento tiene sus submódulos
                  }}
                  disabled={trayendo}
                >
                  <SelectTrigger id="sap-depto" className="h-11 w-full">
                    <SelectValue placeholder="Elige…" />
                  </SelectTrigger>
                  <SelectContent>
                    {permitidos.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sap-tipo">Submódulo</Label>
                <Select value={tipo} onValueChange={setTipo} disabled={trayendo || !departamentoId}>
                  <SelectTrigger id="sap-tipo" className="h-11 w-full">
                    <SelectValue placeholder={departamentoId ? 'Elige…' : 'Primero el departamento'} />
                  </SelectTrigger>
                  <SelectContent>
                    {opcionesTipo.map((o) => (
                      <SelectItem key={o.codigo} value={o.codigo}>
                        {o.texto}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {departamentoId && tipo && (
              <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
                <FolderOpen className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  Se guardan en <strong>{permitidos.find((d) => d.id === departamentoId)?.nombre}</strong> ›{' '}
                  <strong>{carpeta}</strong>.{' '}
                  {tipo === FACTURA_CLIENTE
                    ? 'El sistema lee cada factura (número, cliente, vendedor…) y además guarda los datos de SAP.'
                    : 'Sus datos son los que envía SAP (no se leen).'}
                </span>
              </p>
            )}

            <div className="flex gap-2">
              <Input
                aria-label="No. SAP"
                inputMode="numeric"
                placeholder="No. SAP, ej. 10001223"
                value={docNum}
                onChange={(e) => {
                  setDocNum(e.target.value.replace(/\D/g, ''));
                  setConsulta(null);
                }}
                disabled={trayendo}
                className="h-11"
              />
              {/* Consultar: no va a SAP, solo revisa si ya está en el sistema (no hace falta elegir nada) */}
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={consultando || trayendo || !docNum}
                onClick={() => void consultar()}
              >
                {consultando ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
                Consultar
              </Button>
              <Button type="submit" size="lg" disabled={trayendo || !docNum || !listo}>
                {trayendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CloudDownload aria-hidden="true" />}
                {trayendo ? `Consultando SAP… ${segundos} s` : 'Traer'}
              </Button>
            </div>
            {trayendo && segundos >= 5 && (
              <p className="text-sm text-muted-foreground">
                SAP está enviando los archivos. Las facturas con adjuntos grandes pueden tardar un poco.
              </p>
            )}
          </form>

          {consulta && <ResultadoConsulta consulta={consulta} />}

          {resultados.length > 0 && (
            <div className="mt-4 flex flex-col gap-3">
              {resultados.map((r) => (
                <div key={r.docNum} className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-semibold">No. SAP {r.docNum}</p>
                  {!r.existe ? (
                    <p className="text-sm text-muted-foreground">SAP no tiene una factura con ese número.</p>
                  ) : r.adjuntos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No tiene adjuntos.</p>
                  ) : (
                    <ul className="flex flex-col divide-y">
                      {r.adjuntos.map((a) => {
                        const { texto, clase, Icono } = ESTADOS[a.estado];
                        return (
                          <li key={a.archivo} className="flex items-center gap-3 py-2 text-sm">
                            <Icono className={cn('size-4 shrink-0', clase)} aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block break-words">{a.archivo}</span>
                              <span className={cn('block text-xs', clase)}>{texto}</span>
                            </span>
                            {/* ya está en el sistema (recién traído o de antes): ir a verlo */}
                            {a.documentoId && (
                              <Button asChild variant="outline" size="sm" className="shrink-0">
                                <Link to={`/documentos/${a.documentoId}`}>
                                  <ExternalLink aria-hidden="true" />
                                  Ver documento
                                </Link>
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Lo que respondió "Consultar": si ya está, dónde; si no, que lo puede traer */
function ResultadoConsulta({ consulta }: { consulta: Consulta }) {
  const visibles = consulta.documentos.filter((d) => d.id);
  const ajenos = consulta.documentos.length - visibles.length;

  if (consulta.documentos.length === 0) {
    return (
      <p className="mt-4 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <Search className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          El No. SAP <strong>{consulta.docNum}</strong> <strong>todavía no está</strong> en el sistema. Elige el
          departamento y el submódulo, y presiona <strong>Traer</strong>.
        </span>
      </p>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <p className="mb-2 flex items-center gap-2 font-semibold text-emerald-900">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        El No. SAP {consulta.docNum} ya está en el sistema: no hace falta traerlo.
      </p>
      <ul className="flex flex-col divide-y divide-emerald-200">
        {visibles.map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{d.archivo}</span>
              <span className="block text-xs text-muted-foreground">
                {d.departamento}
                {d.carpeta && ` › ${d.carpeta}`}
                {d.subidoEn && ` · traído el ${fechaHora(d.subidoEn)}`}
              </span>
            </span>
            {d.estadoAprobacion && <EstadoAprobacion estado={d.estadoAprobacion} />}
            <Button asChild variant="outline" size="sm" className="shrink-0 bg-background">
              <Link to={`/documentos/${d.id}`}>
                <ExternalLink aria-hidden="true" />
                Ver documento
              </Link>
            </Button>
          </li>
        ))}
      </ul>
      {ajenos > 0 && (
        <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden="true" />
          {ajenos === 1 ? 'Hay 1 archivo' : `Hay ${ajenos} archivos`} en un departamento al que no tienes acceso.
        </p>
      )}
    </div>
  );
}