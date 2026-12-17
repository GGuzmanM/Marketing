import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSesion } from '../services/sesion';

/** Exige sesión (y opcionalmente un permiso). Obliga a cambiar la contraseña temporal. */
export function RutaProtegida({ permisos }: { permisos?: string[] }) {
  const { usuario, cargando, puede } = useSesion();
  const ubicacion = useLocation();

  if (cargando) return <div className="cargando">Cargando…</div>;
  if (!usuario) {
    const desde = ubicacion.pathname === '/cambiar-contrasena'
      ? '/'
      : `${ubicacion.pathname}${ubicacion.search}${ubicacion.hash}`;
    return <Navigate to="/ingresar" replace state={{ desde }} />;
  }
  if (usuario.debe_cambiar_contrasena && ubicacion.pathname !== '/cambiar-contrasena') {
    return <Navigate to="/cambiar-contrasena" replace />;
  }
  if (permisos && !puede(...permisos)) {
    return <div className="pagina"><p className="aviso aviso-error">No tiene permiso para ver esta sección.</p></div>;
  }
  return <Outlet />;
}
