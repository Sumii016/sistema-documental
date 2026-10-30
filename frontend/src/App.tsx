import { Navigate, Route, Routes } from 'react-router';
import Plantilla from '@/componentes/Plantilla';
import RutaConRol from '@/componentes/RutaConRol';
import RutaProtegida from '@/componentes/RutaProtegida';
import Actividad from '@/paginas/Actividad';
import DetalleFactura from '@/paginas/DetalleFactura';
import Facturas from '@/paginas/Facturas';
import Login from '@/paginas/Login';
import SubirFactura from '@/paginas/SubirFactura';
import Usuarios from '@/paginas/Usuarios';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RutaProtegida />}>
        <Route element={<Plantilla />}>
          <Route path="/" element={<Facturas />} />
          <Route path="/facturas/:id" element={<DetalleFactura />} />
          <Route element={<RutaConRol roles={['ADMIN', 'CARGADOR']} />}>
            <Route path="/subir" element={<SubirFactura />} />
          </Route>
          <Route element={<RutaConRol roles={['ADMIN']} />}>
            <Route path="/actividad" element={<Actividad />} />
            <Route path="/usuarios" element={<Usuarios />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}