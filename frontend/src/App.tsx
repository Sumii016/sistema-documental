import { Navigate, Route, Routes } from 'react-router';
import Plantilla from '@/componentes/Plantilla';
import RutaConRol from '@/componentes/RutaConRol';
import RutaProtegida from '@/componentes/RutaProtegida';
import Actividad from '@/paginas/Actividad';
import AdminDepartamentos from '@/paginas/AdminDepartamentos';
import Buscar from '@/paginas/Buscar';
import Departamento from '@/paginas/Departamento';
import DetalleDocumento from '@/paginas/DetalleDocumento';
import Equipo from '@/paginas/Equipo';
import Facturas from '@/paginas/Facturas';
import Login from '@/paginas/Login';
import Papelera from '@/paginas/Papelera';
import SubirDocumento from '@/paginas/SubirDocumento';
import Usuarios from '@/paginas/Usuarios';
import OtrosDocumentos from '@/paginas/OtrosDocumentos';

// los permisos por departamento los decide el backend; aqui solo se ordenan las pantallas
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RutaProtegida />}>
        <Route element={<Plantilla />}>
          <Route path="/" element={<Navigate to="/facturas" replace />} />
          <Route path="/facturas" element={<Facturas />} />
          <Route path="/otros" element={<OtrosDocumentos />} />
          <Route path="/buscar" element={<Buscar />} />
          <Route path="/departamentos/:id" element={<Departamento />} />
          <Route path="/departamentos/:id/equipo" element={<Equipo />} />
          <Route path="/documentos/:id" element={<DetalleDocumento />} />
          <Route path="/subir" element={<SubirDocumento />} />
          <Route element={<RutaConRol roles={['ADMIN']} />}>
            <Route path="/actividad" element={<Actividad />} />
            <Route path="/usuarios" element={<Usuarios />} />
            <Route path="/admin/departamentos" element={<AdminDepartamentos />} />
            <Route path="/admin/papelera" element={<Papelera />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}