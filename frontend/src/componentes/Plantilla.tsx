import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ChevronsUpDown, FileText, History, LogOut, Upload, Users, type LucideIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, SidebarTrigger,
} from '@/components/ui/sidebar';
import { useSesion } from '@/sesion';
import { NOMBRE_ROL, type Rol } from '@/tipos';
import logo from '@/assets/logo-didemo.png';

interface Opcion {
  ruta: string;
  texto: string;
  icono: LucideIcon;
  roles?: Rol[]; // si no se indica, lo ven todos
}

// para agregar un modulo nuevo se agrega una linea aqui
const MODULOS: Opcion[] = [
  { ruta: '/', texto: 'Facturas por cobrar', icono: FileText },
  { ruta: '/subir', texto: 'Subir factura', icono: Upload, roles: ['ADMIN', 'CARGADOR'] },
];

const ADMINISTRACION: Opcion[] = [
  { ruta: '/usuarios', texto: 'Usuarios', icono: Users, roles: ['ADMIN'] },
  { ruta: '/actividad', texto: 'Actividad', icono: History, roles: ['ADMIN'] },
];

function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function GrupoMenu({ titulo, opciones, actual }: { titulo: string; opciones: Opcion[]; actual: string }) {
  if (opciones.length === 0) return null;
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{titulo}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {opciones.map(({ ruta, texto, icono: Icono }) => (
            <SidebarMenuItem key={ruta}>
              <SidebarMenuButton
                asChild
                size="lg"
                isActive={actual === ruta}
                className="text-[15px] data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:hover:bg-primary data-[active=true]:hover:text-primary-foreground"
              >
                <NavLink to={ruta} end>
                  <Icono aria-hidden="true" />
                  <span>{texto}</span>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export default function Plantilla() {
  const { usuario, cerrar } = useSesion();
  const { pathname } = useLocation();
  const navegar = useNavigate();
  if (!usuario) return null;

  // el menu solo muestra lo que el rol puede usar (el backend igual lo protege)
  const puedeVer = (o: Opcion) => !o.roles || o.roles.includes(usuario.rol);

  async function salir() {
    await cerrar();
    navegar('/login', { replace: true });
  }

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="px-5 py-6">
          <img src={logo} alt="DIDEMO · Distribuidora de Motores S.A. — Honda" className="h-12 w-full object-contain object-left" />
        </SidebarHeader>

        <SidebarContent className="px-2">
          <GrupoMenu titulo="Módulos" opciones={MODULOS.filter(puedeVer)} actual={pathname} />
          <GrupoMenu titulo="Administración" opciones={ADMINISTRACION.filter(puedeVer)} actual={pathname} />
        </SidebarContent>

        <SidebarFooter className="p-4">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" onClick={salir} className="text-[15px] text-muted-foreground">
                <LogOut aria-hidden="true" />
                <span>Cerrar sesión</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="bg-[#f4f3f1]">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-white/85 px-4 backdrop-blur sm:px-6">
          <SidebarTrigger aria-label="Mostrar u ocultar el menú" />
          <div className="flex-1" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted">
                <Avatar className="size-9">
                  <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">
                    {iniciales(usuario.nombre)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-sm font-semibold">{usuario.nombre}</span>
                  <span className="text-xs text-muted-foreground">{NOMBRE_ROL[usuario.rol]}</span>
                </span>
                <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <div className="text-sm font-semibold">{usuario.nombre}</div>
                <div className="truncate text-xs text-muted-foreground">{usuario.correo}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={salir}>
                <LogOut aria-hidden="true" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 sm:p-8">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}