import { Navigate, Outlet } from "react-router";
import { useSesion } from "../sesion";

// como el " if (!isset($_SESSION['usuario'])) header('Location: login.php')"
export default function RutaProtegida() {
    const { usuario, cargando } = useSesion();
    if (cargando) return <p className="p-8 text-muted-foreground">Cargando...</p>;
    return usuario ? <Outlet /> : <Navigate to="/login" replace />;
}