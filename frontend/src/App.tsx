import { Navigate, Route, Routes } from 'react-router';
import Plantilla from '@/componentes/Plantilla';
import RutaProtegida from '@/componentes/RutaProtegida';
import Inicio from '@/paginas/Inicio';
import Login from '@/paginas/Login';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RutaProtegida />}>
        <Route element={<Plantilla />}>
          <Route path="/" element={<Inicio />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}