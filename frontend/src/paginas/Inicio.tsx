import { useSesion } from '@/sesion';

export default function Inicio() {
  const { usuario } = useSesion();
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-4xl font-bold">Hola, {usuario?.nombre}</h1>
      <p className="text-muted-foreground">Aquí irá la búsqueda de facturas (siguiente lección).</p>
    </div>
  );
}