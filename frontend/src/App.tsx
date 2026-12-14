import { Navigate, Route, Routes } from 'react-router';
import Plantilla from '@/componentes/Plantilla';
import RutaConRol from '@/componentes/RutaConRol';
import RutaProtegida from '@/componentes/RutaProtegida';
import Actividad from '@/paginas/Actividad';
import Aprobaciones from '@/paginas/Aprobaciones';
import AdminDepartamentos from '@/paginas/AdminDepartamentos';
import AdminEscaneres from '@/paginas/AdminEscaneres';
import AdminLectura from '@/paginas/AdminLectura';
import Buscar from '@/paginas/Buscar';
import CargaMasiva from '@/paginas/CargaMasiva';
import Departamento from '@/paginas/Departamento';
import DetalleDocumento from '@/paginas/DetalleDocumento';
import Equipo from '@/paginas/Equipo';
import Inicio from '@/paginas/Inicio';
import Login from '@/paginas/Login';
import MiPerfil from '@/paginas/MiPerfil';
import Modulo from '@/paginas/Modulo';
import Papelera from '@/paginas/Papelera';
import PorClasificar from '@/paginas/PorClasificar';
import TraerDeSap from '@/paginas/TraerDeSap';
import SubirDocumento from '@/paginas/SubirDocumento';
import Usuarios from '@/paginas/Usuarios';
import AdminModulos from '@/paginas/AdminModulos';

// Los permisos por departamento los decide el backend; aquí solo se ordenan las pantallas
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RutaProtegida />}>
        <Route element={<Plantilla />}>
          <Route path="/" element={<Inicio />} />
          {/* Módulos: /modulo/3 (grupo) y /modulos/CON (tipo suelto) */}
          <Route path="/modulo/:id" element={<Modulo />} />
          <Route path="/modulos/:codigo" element={<Modulo />} />
          {/* Enlaces viejos */}
          <Route path="/facturas" element={<Navigate to="/modulos/FAC" replace />} />
          <Route path="/otros" element={<Navigate to="/buscar" replace />} />
          <Route path="/buscar" element={<Buscar />} />
          <Route path="/departamentos/:id" element={<Departamento />} />
          <Route path="/departamentos/:id/equipo" element={<Equipo />} />
          <Route path="/documentos/:id" element={<DetalleDocumento />} />
          <Route path="/subir" element={<SubirDocumento />} />
          <Route path="/carga-masiva" element={<CargaMasiva />} />
          <Route path="/perfil" element={<MiPerfil />} />
          <Route path="/aprobaciones" element={<Aprobaciones />} />
          <Route path="/por-clasificar" element={<PorClasificar />} />
          <Route path="/traer-de-sap" element={<TraerDeSap />} />
          <Route element={<RutaConRol roles={['ADMIN']} />}>
            <Route path="/actividad" element={<Actividad />} />
            <Route path="/usuarios" element={<Usuarios />} />
            <Route path="/admin/departamentos" element={<AdminDepartamentos />} />
            <Route path="/admin/lectura" element={<AdminLectura />} />
            <Route path="/admin/escaneres" element={<AdminEscaneres />} />
            <Route path="/admin/papelera" element={<Papelera />} />
            <Route path="/admin/modulos" element={<AdminModulos />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}