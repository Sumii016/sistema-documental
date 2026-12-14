import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  Archive, Blocks, Plug, Printer, ScanText, Shapes, Building2, ChevronRight, ClipboardCheck, LayoutDashboard, ChevronsUpDown, Folder, History, LogOut,
  Trash2, UserRound, Users, type LucideIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarInset, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  alCambiarModulos, arbolActivo, iconoDeModulo, pedirArbol, rutaModulo, rutaSuelto,
  type Arbol, type ModuloArbol,
} from '@/lib/modulos';
import { api } from '@/api';
import { EVENTO_APROBACIONES } from '@/lib/documentos';
import { useSesion } from '@/sesion';
import { NOMBRE_ROL, type MiDepartamento } from '@/tipos';
import logo from '@/assets/logo-blanco.png'; // versión blanca: va sobre el menú esmeralda
import logoIcono from '@/assets/logo-icono.png';

interface Opcion {
  ruta: string;
  texto: string;
  icono: LucideIcon;
  visible?: boolean; // si no se indica, lo ven todos
  contador?: number; // número a la derecha (ej. aprobaciones pendientes)
}

interface Miga {
  texto: string;
  ruta?: string; // la última no lleva enlace (es donde estás)
}

function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

// shadcn guarda en una cookie si el menú quedó abierto o cerrado; aquí la leemos al entrar.
// Solo guarda "true/false": no es un dato sensible.
function menuAbiertoGuardado(): boolean {
  try {
    return !document.cookie.split('; ').includes('sidebar_state=false');
  } catch {
    return true;
  }
}

// ---- Ruta de dónde estás ("migas de pan") ----
const NOMBRES: Record<string, string> = {
  '/': 'Inicio',
  '/facturas': 'Facturas',
  '/otros': 'Otros documentos',
  '/buscar': 'Buscar documentos',
  '/subir': 'Subir documento',
  '/carga-masiva': 'Carga masiva',
  '/usuarios': 'Usuarios',
  '/actividad': 'Actividad',
  '/admin/departamentos': 'Departamentos',
  '/admin/papelera': 'Papelera',
  '/admin/modulos': 'Módulos',
  '/admin/lectura': 'Lectura de documentos',
  '/admin/escaneres': 'Escáneres',
  '/perfil': 'Mi perfil',
  '/aprobaciones': 'Aprobaciones',
  '/por-clasificar': 'Por clasificar',
  '/traer-de-sap': 'Traer de SAP',
};

function migasDe(ruta: string, sub: string, departamentos: MiDepartamento[], arbol: Arbol): Miga[] {
  // Módulo (y submódulo, si hay ?sub=)
  const grupo = /^\/modulo\/(\d+)/.exec(ruta);
  if (grupo) {
    const modulo = arbol.modulos.find((m) => String(m.id) === grupo[1]);
    const nombre = modulo?.nombre ?? 'Módulo';
    const tipo = modulo?.tipos.find((t) => t.codigo === sub);
    return tipo
      ? [{ texto: 'Módulos' }, { texto: nombre, ruta: rutaModulo(modulo!.id) }, { texto: tipo.nombre }]
      : [{ texto: 'Módulos' }, { texto: nombre }];
  }
  // Tipo suelto (sin módulo)
  const suelto = /^\/modulos\/([^/]+)/.exec(ruta);
  if (suelto) {
    const codigo = decodeURIComponent(suelto[1]!);
    return [{ texto: 'Módulos' }, { texto: arbol.sueltos.find((t) => t.codigo === codigo)?.nombre ?? codigo }];
  }
  const depto = /^\/departamentos\/([^/]+)(\/equipo)?/.exec(ruta);
  if (depto) {
    const encontrado = departamentos.find((d) => String(d.id) === depto[1]);
    const nombre = encontrado?.nombre ?? 'Departamento';
    // el histórico vive en Administración, no en Departamentos
    const grupo = encontrado?.esHistorico ? 'Administración' : 'Departamentos';
    return depto[2]
      ? [{ texto: grupo }, { texto: nombre, ruta: `/departamentos/${depto[1]}` }, { texto: 'Equipo' }]
      : [{ texto: grupo }, { texto: nombre }];
  }
  if (ruta.startsWith('/documentos/')) return [{ texto: 'Documentos' }, { texto: 'Detalle' }];
  if (ruta.startsWith('/admin/') || ruta === '/usuarios' || ruta === '/actividad') {
    return [{ texto: 'Administración' }, { texto: NOMBRES[ruta] ?? '' }];
  }
  return [{ texto: NOMBRES[ruta] ?? '' }];
}

// ---- Piezas (fuera del componente principal: no se recrean en cada render) ----

function GrupoMenu({ titulo, opciones, actual }: { titulo: string; opciones: Opcion[]; actual: string }) {
  if (opciones.length === 0) return null;
  return (
    <SidebarGroup>
      {/* Títulos de grupo pequeños y en mayúsculas, como el bloque Sidebar 01 */}
      <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/50">
        {titulo}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {opciones.map(({ ruta, texto, icono: Icono, contador }) => (
            <SidebarMenuItem key={ruta}>
              <SidebarMenuButton
                asChild
                tooltip={texto} // se ve al pasar el mouse cuando el menú está colapsado
                // "/" (Inicio) solo se marca en "/" exacto; los demás también en sus subpáginas
                isActive={actual === ruta || (ruta !== '/' && actual.startsWith(`${ruta}/`))}
                // Activo: fondo menta translúcido y texto blanco, con una rayita menta a la izquierda
                className={CLASE_BOTON}
              >
                <NavLink to={ruta} end>
                  <Icono aria-hidden="true" className="size-4" />
                  <span>{texto}</span>
                </NavLink>
              </SidebarMenuButton>
              {Boolean(contador) && (
                <SidebarMenuBadge
                  aria-label={`${contador} pendiente(s)`}
                  className="rounded-full bg-amber-400 font-semibold text-marca-oscuro peer-hover/menu-button:text-marca-oscuro peer-data-active/menu-button:text-marca-oscuro"
                >
                  {contador! > 99 ? '99+' : contador}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

const CLASE_BOTON =
  'relative h-9 rounded-lg text-sm text-white/75 transition-colors duration-200 hover:bg-white/10 hover:text-white data-[active=true]:bg-marca-acento/20 data-[active=true]:font-semibold data-[active=true]:text-white data-[active=true]:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--marca-acento)_25%,transparent)] data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:rounded-full data-[active=true]:before:bg-marca-acento group-data-[collapsible=icon]:before:hidden';

/**
 * Un módulo del menú. Con un solo submódulo: enlace directo.
 * Con varios: el nombre lleva a la página del módulo y la flecha despliega sus submódulos.
 */
function ModuloMenu({ m, actual, sub }: { m: ModuloArbol; actual: string; sub: string }) {
  const ruta = rutaModulo(m.id);
  const enEste = actual === ruta;
  const [abierto, setAbierto] = useState(enEste); // abierto si estás dentro de ese módulo
  const Icono = iconoDeModulo(m.nombre);

  // Si entras al módulo desde otro lado (Inicio, Subir…), se despliega solo
  const [antes, setAntes] = useState(enEste);
  if (enEste !== antes) {
    setAntes(enEste);
    if (enEste) setAbierto(true);
  }

  const varios = m.tipos.length > 0; // siempre se ven sus submódulos, aunque sea uno
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild tooltip={m.nombre} isActive={enEste && (!varios || !sub)} className={CLASE_BOTON}>
        <Link to={ruta}>
          <Icono aria-hidden="true" className="size-4" />
          <span>{m.nombre}</span>
        </Link>
      </SidebarMenuButton>
      {varios && (
        <>
          <SidebarMenuAction
            onClick={() => setAbierto((a) => !a)}
            aria-label={abierto ? `Ocultar submódulos de ${m.nombre}` : `Mostrar submódulos de ${m.nombre}`}
            aria-expanded={abierto}
            className="text-white/60 hover:bg-white/10 hover:text-white"
          >
            <ChevronRight className={`transition-transform ${abierto ? 'rotate-90' : ''}`} aria-hidden="true" />
          </SidebarMenuAction>
          {abierto && (
            <SidebarMenuSub>
              {m.tipos.map((t) => (
                <SidebarMenuSubItem key={t.codigo}>
                  <SidebarMenuSubButton
                    asChild
                    isActive={enEste && sub === t.codigo}
                    className="text-white/70 transition-colors duration-200 hover:bg-white/10 hover:text-white data-[active=true]:bg-marca-acento/20 data-[active=true]:font-semibold data-[active=true]:text-white"
                  >
                    <Link to={rutaModulo(m.id, t.codigo)}>{t.nombre}</Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              ))}
            </SidebarMenuSub>
          )}
        </>
      )}
    </SidebarMenuItem>
  );
}

function GrupoModulos({ arbol, actual, sub }: { arbol: Arbol; actual: string; sub: string }) {
  if (arbol.modulos.length === 0 && arbol.sueltos.length === 0) return null;
  return (
    <SidebarGroup>
      <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/50">
        Módulos
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {arbol.modulos.map((m) => <ModuloMenu key={m.id} m={m} actual={actual} sub={sub} />)}
          {/* Tipos sin módulo (Contrato, Otro) */}
          {arbol.sueltos.map((t) => {
            const ruta = rutaSuelto(t.codigo);
            const Icono = iconoDeModulo(t.nombre);
            return (
              <SidebarMenuItem key={t.codigo}>
                <SidebarMenuButton asChild tooltip={t.nombre} isActive={actual === ruta} className={CLASE_BOTON}>
                  <Link to={ruta}>
                    <Icono aria-hidden="true" className="size-4" />
                    <span>{t.nombre}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function Logo() {
  return (
    <>
      {/* Menú abierto: logo completo */}
      <img
        src={logo}
        alt="Sistema de Gestión Documental"
        className="mx-auto h-auto w-full max-w-[190px] object-contain group-data-[collapsible=icon]:hidden"
      />
      {/* Menú colapsado: solo el ala de Honda */}
      <img
        src={logoIcono}
        alt=""
        aria-hidden="true"
        className="mx-auto hidden size-8 object-contain group-data-[collapsible=icon]:block"
      />
    </>
  );
}

function MenuUsuario({ salir }: { salir: () => void }) {
  const { usuario } = useSesion();
  const { isMobile } = useSidebar();
  if (!usuario) return null;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={usuario.nombre}
              className="rounded-xl text-white hover:bg-white/10 hover:text-white data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="size-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-marca-acento text-xs font-semibold text-marca-oscuro">
                  {iniciales(usuario.nombre)}
                </AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-semibold">{usuario.nombre}</span>
                <span className="truncate text-xs text-white/60">{NOMBRE_ROL[usuario.rol]}</span>
              </span>
              <ChevronsUpDown className="ml-auto size-4 text-white/60" aria-hidden="true" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? 'bottom' : 'right'} align="end" sideOffset={8} className="w-60">
            <DropdownMenuLabel className="font-normal">
              <div className="text-sm font-semibold">{usuario.nombre}</div>
              <div className="truncate text-xs text-muted-foreground">{usuario.correo}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/perfil">
                <UserRound aria-hidden="true" />
                Mi perfil
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={salir}>
              <LogOut aria-hidden="true" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function Migas({ migas }: { migas: Miga[] }) {
  return (
    <nav aria-label="Ruta" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm">
        {migas.map((m, i) => {
          const ultima = i === migas.length - 1;
          return (
            <li
              key={`${m.texto}-${i}`}
              // En celular solo se ve la última, para que quepa
              className={`flex min-w-0 items-center gap-1.5 ${ultima ? '' : 'hidden md:flex'}`}
            >
              {ultima ? (
                <span aria-current="page" className="truncate font-semibold text-foreground">
                  {m.texto}
                </span>
              ) : m.ruta ? (
                <Link to={m.ruta} className="truncate text-muted-foreground hover:text-foreground">
                  {m.texto}
                </Link>
              ) : (
                <span className="truncate text-muted-foreground">{m.texto}</span>
              )}
              {!ultima && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ---- Plantilla ----

export default function Plantilla() {
  const { usuario, departamentos, cerrar } = useSesion();
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const [abiertoAlEntrar] = useState(menuAbiertoGuardado);
  const [params] = useSearchParams();
  const sub = params.get('sub') ?? '';
  const [arbol, setArbol] = useState<Arbol>({ modulos: [], sueltos: [] });
  const [versionModulos, setVersionModulos] = useState(0);
  const [porRevisar, setPorRevisar] = useState(0); // aprobaciones pendientes (solo quien aprueba)
  const esJefe = departamentos.some((d) => d.esJefe || d.puedeAprobar); // jefe o permiso "Aprobar"
  const [sapConectado, setSapConectado] = useState(false); // "Traer de SAP": la conexión existe

  useEffect(() => {
    let vigente = true;
    api<{ conectado: boolean }>('/sap/estado')
      .then((e) => vigente && setSapConectado(e.conectado))
      .catch(() => {}); // sin respuesta: no se muestra
    return () => {
      vigente = false;
    };
  }, []);

  // Módulos y submódulos activos. Se recargan cuando el ADMIN los cambia.
  useEffect(() => alCambiarModulos(() => setVersionModulos((v) => v + 1)), []);
  useEffect(() => {
    let vigente = true;
    pedirArbol()
      .then((a) => vigente && setArbol(arbolActivo(a)))
      .catch(() => vigente && setArbol({ modulos: [], sueltos: [] })); // sin módulos, el menú sigue funcionando
    return () => {
      vigente = false;
    };
  }, [versionModulos]);

  // Número de aprobaciones pendientes: al entrar, al cambiar de página y cuando alguien aprueba o rechaza
  useEffect(() => {
    if (!esJefe) return;
    let vigente = true;
    const pedir = () =>
      api<{ total: number }>('/aprobaciones/conteo')
        .then((c) => vigente && setPorRevisar(c.total))
        .catch(() => {});
    pedir();
    window.addEventListener(EVENTO_APROBACIONES, pedir);
    return () => {
      vigente = false;
      window.removeEventListener(EVENTO_APROBACIONES, pedir);
    };
  }, [esJefe, pathname]);

  if (!usuario) return null;

  // el menu solo muestra lo que la persona puede usar (el backend igual lo protege)
  const esAdmin = usuario.rol === 'ADMIN';
  const puedeVer = (o: Opcion) => o.visible !== false;

  // Herramientas generales
  const PRINCIPAL: Opcion[] = [
    { ruta: '/', texto: 'Inicio', icono: LayoutDashboard },
    // todos: lo que envié. Jefes y ADMIN: además lo que deben revisar (con el número)
    { ruta: '/aprobaciones', texto: 'Aprobaciones', icono: ClipboardCheck, contador: esJefe ? porRevisar : 0 },
    // lo subido como "Otro" que parece otro tipo: lo clasifica quien puede subir
    { ruta: '/por-clasificar', texto: 'Por clasificar', icono: Shapes, visible: departamentos.some((d) => d.puedeSubir) },
    // quien puede subir en algún departamento (lo trae a uno de esos)
    {
      ruta: '/traer-de-sap',
      texto: 'Traer de SAP',
      icono: Plug,
      visible: sapConectado && departamentos.some((d) => d.puedeSubir && !d.esHistorico),
    },
  ];

  // "Datos históricos" no va con los departamentos: va en Administración
  const historico = departamentos.find((d) => d.esHistorico);

  // Un acceso por cada departamento del usuario (ADMIN: todos)
  const DEPARTAMENTOS: Opcion[] = departamentos
    .filter((d) => !d.esHistorico)
    .map((d) => ({
      ruta: `/departamentos/${d.id}`,
      texto: d.nombre,
      icono: Folder,
    }));

  const ADMINISTRACION: Opcion[] = [
    { ruta: '/admin/departamentos', texto: 'Departamentos', icono: Building2, visible: esAdmin },
    { ruta: '/admin/modulos', texto: 'Módulos', icono: Blocks, visible: esAdmin },
    { ruta: '/admin/lectura', texto: 'Lectura', icono: ScanText, visible: esAdmin },
    { ruta: '/admin/escaneres', texto: 'Escáneres', icono: Printer, visible: esAdmin },
    { ruta: '/usuarios', texto: 'Usuarios', icono: Users, visible: esAdmin },
    {
      ruta: historico ? `/departamentos/${historico.id}` : '/admin/departamentos',
      texto: 'Datos históricos',
      icono: Archive,
      visible: esAdmin && !!historico,
    },
    { ruta: '/admin/papelera', texto: 'Papelera', icono: Trash2, visible: esAdmin },
    { ruta: '/actividad', texto: 'Actividad', icono: History, visible: esAdmin },
  ];

  async function salir() {
    await cerrar();
    navegar('/login', { replace: true });
  }

  return (
    // Los tooltips del menú (nombre al pasar el mouse) necesitan este "proveedor" alrededor
    <TooltipProvider delayDuration={0}>
      <SidebarProvider defaultOpen={abiertoAlEntrar}>

        <Sidebar collapsible="icon">
          <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
            <div className="mx-2 mt-4 mb-2 border-b border-white/10 px-2 pt-1 pb-4 group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:px-0">
              <Logo />
            </div>
            <GrupoMenu titulo="Menú principal" opciones={PRINCIPAL.filter(puedeVer)} actual={pathname} />
            <GrupoModulos arbol={arbol} actual={pathname} sub={sub} />
            <GrupoMenu titulo="Departamentos" opciones={DEPARTAMENTOS} actual={pathname} />
            <GrupoMenu titulo="Administración" opciones={ADMINISTRACION.filter(puedeVer)} actual={pathname} />
          </SidebarContent>

          <SidebarFooter className="border-t border-white/10 p-3">
            <MenuUsuario salir={salir} />
          </SidebarFooter>

          {/* Franja en el borde del menú: clic para abrir/cerrar */}
          <SidebarRail />
        </Sidebar>

      <SidebarInset className="sgd-workspace bg-transparent">
        <header className="flex h-16 items-center gap-3 border-b border-white/60 bg-white/55 px-4 shadow-[0_8px_24px_-18px_color-mix(in_srgb,var(--marca-oscuro)_35%,transparent)] backdrop-blur-xl sm:px-6">
          <SidebarTrigger aria-label="Mostrar u ocultar el menú" className="-ml-1" />
          <div aria-hidden="true" className="h-5 w-px bg-border" />
          <Migas migas={migasDe(pathname, sub, departamentos, arbol)} />
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 sm:p-8">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
    </TooltipProvider>
  );
}