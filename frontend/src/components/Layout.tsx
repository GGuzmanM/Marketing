import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, type ResumenTrabajos } from '../services/api';
import { useSesion } from '../services/sesion';
import { useTema } from '../services/tema';
import { Avatar } from './Campo';
import { Icono, type NombreIcono } from './Icono';
import { usePersonajes } from './Personaje';

/** Menú según permisos: cada persona ve solo lo que usa. */
const MENU: { ruta: string; texto: string; icono: NombreIcono; permisos: string[]; ocultarSi?: string }[] = [
  { ruta: '/', texto: 'Inicio', icono: 'inicio', permisos: [] },
  { ruta: '/solicitudes', texto: 'Solicitudes', icono: 'solicitudes', permisos: ['ticket.ver'] },
  { ruta: '/trabajos', texto: 'Trabajos', icono: 'trabajos', permisos: ['trabajo.ver'] },
  { ruta: '/aprobaciones', texto: 'Por aprobar', icono: 'aprobar', permisos: ['trabajo.ver'] },
  { ruta: '/actividades', texto: 'Actividades', icono: 'calendario', permisos: ['trabajo.ver'] },
  { ruta: '/catalogos', texto: 'Catálogos', icono: 'catalogos', permisos: ['catalogo.gestionar', 'trabajo.crear'] },
  { ruta: '/usuarios', texto: 'Usuarios', icono: 'usuarios', permisos: ['usuario.gestionar'] },
  { ruta: '/almacenamiento', texto: 'Archivos (NAS)', icono: 'disco', permisos: ['usuario.gestionar'] },
  { ruta: '/delegaciones', texto: 'Delegaciones', icono: 'delegaciones', permisos: ['ticket.aprobar'], ocultarSi: 'usuario.gestionar' },
  { ruta: '/auditoria', texto: 'Auditoría', icono: 'auditoria', permisos: ['auditoria.ver'] },
];

export function Layout() {
  const { usuario, salir, puede } = useSesion();
  const { tema, alternar } = useTema();
  const personajes = usePersonajes();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [porDecidir, setPorDecidir] = useState(0);
  const veTrabajos = puede('trabajo.ver');

  // Aviso en el menú de lo que espera la decisión de esta persona
  useEffect(() => {
    if (!veTrabajos) return;
    api.get<ResumenTrabajos>('/trabajos/resumen').then(r => setPorDecidir(r.porDecidir)).catch(() => {});
  }, [pathname, veTrabajos]);

  const nombre = `${usuario?.nombres ?? ''} ${usuario?.apellidos ?? ''}`.trim();

  const cerrar = async () => {
    await salir();
    navegar('/ingresar');
  };

  const marca = (
    <Link to="/" className="marca" style={{ color: 'inherit', textDecoration: 'none' }}>
      <img src="/icon-192.png" alt="" width={34} height={34} />
      <div><strong>Marketing</strong><span>Limablue</span></div>
    </Link>
  );
  const botonTema = (
    <button className="boton-icono" onClick={alternar} title={tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}>
      <Icono nombre={tema === 'oscuro' ? 'sol' : 'luna'} />
      <span>{tema === 'oscuro' ? 'Claro' : 'Oscuro'}</span>
    </button>
  );

  const botonPersonajes = (
    <button className="boton-icono" onClick={personajes.alternar} aria-pressed={personajes.visibles}
      title={personajes.visibles ? 'Ocultar los personajes' : 'Mostrar los personajes'}>
      <Icono nombre="cara" />
    </button>
  );

  return (
    <div className="marco">
      {/* En celular: barra arriba con la marca y menú abajo */}
      <header className="barra-movil">
        {marca}
        <div className="menu-botones">
          {botonTema}
          {botonPersonajes}
          <Link className="boton-icono" to="/cambiar-contrasena" title="Cambiar contraseña"><Icono nombre="llave" /></Link>
          <button className="boton-icono" onClick={cerrar} title="Salir"><Icono nombre="salir" /></button>
        </div>
      </header>

      <aside className="menu">
        {marca}
        <nav className="nav" aria-label="Menú principal">
          {MENU.filter(m => (!m.permisos.length || puede(...m.permisos)) && !(m.ocultarSi && puede(m.ocultarSi))).map(m => (
            <NavLink key={m.ruta} to={m.ruta} end={m.ruta === '/'} className="nav-enlace">
              <Icono nombre={m.icono} tamano={19} />
              <span>{m.texto}</span>
              {m.ruta === '/aprobaciones' && porDecidir > 0 && <span className="insignia" aria-label={`${porDecidir} por decidir`}>{porDecidir}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="menu-pie">
          <div className="persona">
            <Avatar nombre={nombre} />
            <div className="persona-datos">
              <strong>{nombre}</strong>
              <span>{usuario?.area ?? usuario?.usuario}</span>
            </div>
          </div>
          <div className="menu-botones">
            {botonTema}
            {botonPersonajes}
            <Link className="boton-icono" to="/cambiar-contrasena" title="Cambiar contraseña"><Icono nombre="llave" /></Link>
            <button className="boton-icono" onClick={cerrar} title="Salir"><Icono nombre="salir" /><span>Salir</span></button>
          </div>
        </div>
      </aside>

      <main className="contenido">
        <Outlet />
      </main>
    </div>
  );
}
