import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { hayCapaBloqueante, useCapaModal } from '../services/capas';
import { guardarLocal, leerLocal } from '../services/formato';
import { useSesion } from '../services/sesion';
import { useTema } from '../services/tema';
import { Avatar } from './Campo';
import { Icono, type NombreIcono } from './Icono';
import { PaletaComandos } from './PaletaComandos';
import { usePersonajes } from './Personaje';

interface EntradaMenu {
  ruta: string;
  texto: string;
  icono: NombreIcono;
  grupo: 'operacion' | 'administracion';
  permisos: string[];
  ocultarSi?: string;
}

/** Menú según permisos: cada persona ve solo lo que usa. */
const MENU: EntradaMenu[] = [
  { ruta: '/', texto: 'Inicio', icono: 'inicio', grupo: 'operacion', permisos: [] },
  { ruta: '/solicitudes', texto: 'Solicitudes', icono: 'solicitudes', grupo: 'operacion', permisos: ['ticket.ver'] },
  { ruta: '/trabajos', texto: 'Trabajos', icono: 'trabajos', grupo: 'operacion', permisos: ['trabajo.ver'] },
  { ruta: '/aprobaciones', texto: 'Por aprobar', icono: 'aprobar', grupo: 'operacion', permisos: ['trabajo.ver'] },
  { ruta: '/actividades', texto: 'Actividades', icono: 'calendario', grupo: 'operacion', permisos: ['trabajo.ver'] },
  { ruta: '/resumen', texto: 'Resumen', icono: 'grafica', grupo: 'operacion', permisos: ['trabajo.ver', 'reporte.ver'] },
  { ruta: '/catalogos', texto: 'Catálogos', icono: 'catalogos', grupo: 'administracion', permisos: ['catalogo.gestionar', 'trabajo.crear'] },
  { ruta: '/usuarios', texto: 'Usuarios', icono: 'usuarios', grupo: 'administracion', permisos: ['usuario.gestionar'] },
  { ruta: '/almacenamiento', texto: 'Archivos (NAS)', icono: 'disco', grupo: 'administracion', permisos: ['usuario.gestionar'] },
  { ruta: '/delegaciones', texto: 'Delegaciones', icono: 'delegaciones', grupo: 'administracion', permisos: ['ticket.aprobar'], ocultarSi: 'usuario.gestionar' },
  { ruta: '/auditoria', texto: 'Auditoría', icono: 'auditoria', grupo: 'administracion', permisos: ['auditoria.ver'] },
];

const SECCIONES_MIGAS: Record<string, string> = {
  solicitudes: 'Solicitudes',
  trabajos: 'Trabajos',
  aprobaciones: 'Por aprobar',
  actividades: 'Actividades',
  resumen: 'Resumen por persona',
  flujos: 'Flujos de trabajo',
  catalogos: 'Catálogos',
  usuarios: 'Usuarios',
  almacenamiento: 'Archivos (NAS)',
  delegaciones: 'Delegaciones',
  auditoria: 'Auditoría',
  'cambiar-contrasena': 'Cambiar contraseña',
};

function describirRuta(pathname: string): { seccion: string; sub?: string } {
  const partes = pathname.split('/').filter(Boolean);
  if (!partes.length) return { seccion: 'Panel principal' };
  const base = SECCIONES_MIGAS[partes[0]] ?? partes[0];
  if (partes.length === 1) return { seccion: base };
  const segundo = partes[1];
  if (segundo === 'nuevo' || segundo === 'registrar') return { seccion: base, sub: segundo === 'nuevo' ? 'Nuevo' : 'Registrar' };
  let decodificado = segundo;
  try { decodificado = decodeURIComponent(segundo); } catch { /* codificación inválida en URL */ }
  return { seccion: base, sub: decodificado };
}

export function Layout() {
  const { usuario, salir, puede, resumenTrabajos } = useSesion();
  const { tema, alternar } = useTema();
  const personajes = usePersonajes();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [paletaAbierta, setPaletaAbierta] = useState(false);
  const [masMovil, setMasMovil] = useState(false);
  const [compacto, setCompacto] = useState(() => leerLocal('mkt_menu_compacto') === '1');
  const hojaMovilRef = useRef<HTMLDivElement>(null);

  const porDecidir = resumenTrabajos?.porDecidir ?? 0;

  useCapaModal(masMovil, hojaMovilRef, () => setMasMovil(false));

  const alternarMenu = () => {
    setCompacto(c => {
      const siguiente = !c;
      guardarLocal('mkt_menu_compacto', siguiente ? '1' : '0');
      return siguiente;
    });
  };

  // Atajo global Ctrl+K / Cmd+K (se pausa si hay un diálogo de confirmación o visor bloqueante encima)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (hayCapaBloqueante()) return;
        e.preventDefault();
        setPaletaAbierta(a => !a);
      }
    };
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, []);

  // Cierra el cajón móvil al navegar
  useEffect(() => { setMasMovil(false); }, [pathname]);

  const visibles = useMemo(
    () => MENU.filter(m => (!m.permisos.length || puede(...m.permisos)) && !(m.ocultarSi && puede(m.ocultarSi))),
    [puede],
  );
  const operacion = visibles.filter(m => m.grupo === 'operacion');
  const administracion = visibles.filter(m => m.grupo === 'administracion');

  // En celular mostramos hasta 4 destinos principales + "Más" si hay más de 5, evitando recortes en pantallas angostas
  const usaMasMovil = visibles.length > 5;
  const barraMovilItems = usaMasMovil ? visibles.slice(0, 4) : visibles;
  const restoMovilItems = usaMasMovil ? visibles.slice(4) : [];
  const activoEnResto = restoMovilItems.some(m => pathname === m.ruta || (m.ruta !== '/' && pathname.startsWith(`${m.ruta}/`)));

  const nombre = `${usuario?.nombres ?? ''} ${usuario?.apellidos ?? ''}`.trim();
  const migas = describirRuta(pathname);

  const cerrar = async () => {
    await salir();
    navegar('/ingresar');
  };

  const marca = (
    <Link to="/" className="marca" style={{ color: 'inherit', textDecoration: 'none' }}>
      <img src="/icon-192.png" alt="" width={34} height={34} />
      <div>
        <strong>Marketing</strong>
        <span className="marca-etiqueta">Limablue</span>
      </div>
    </Link>
  );
  const botonTema = (
    <button type="button" className="boton-icono" onClick={alternar}
      title={tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      aria-label={tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}>
      <Icono nombre={tema === 'oscuro' ? 'sol' : 'luna'} />
      <span>{tema === 'oscuro' ? 'Claro' : 'Oscuro'}</span>
    </button>
  );

  const botonPersonajes = (
    <button type="button" className="boton-icono" onClick={personajes.alternar} aria-pressed={personajes.visibles}
      title={personajes.visibles ? 'Ocultar los personajes' : 'Mostrar los personajes'}
      aria-label={personajes.visibles ? 'Ocultar los personajes' : 'Mostrar los personajes'}>
      <Icono nombre="cara" />
    </button>
  );

  const renderEnlace = (m: EntradaMenu) => (
    <NavLink key={m.ruta} to={m.ruta} end={m.ruta === '/'} className="nav-enlace" title={compacto ? m.texto : undefined}>
      <Icono nombre={m.icono} tamano={19} />
      <span>{m.texto}</span>
      {m.ruta === '/aprobaciones' && porDecidir > 0 && (
        <span className="insignia" aria-label={`${porDecidir} por decidir`}>{porDecidir}</span>
      )}
    </NavLink>
  );

  const accionRapida = puede('ticket.registrar')
    ? { a: '/solicitudes/registrar', texto: 'Registrar pedido' }
    : puede('trabajo.crear')
      ? { a: '/trabajos/nuevo', texto: 'Nuevo trabajo' }
      : null;

  return (
    <div className={`marco ${compacto ? 'marco-compacto' : ''}`}>
      {/* En celular: barra arriba con la marca, buscador y controles */}
      <header className="barra-movil">
        {marca}
        <div className="menu-botones">
          <button type="button" className="boton-icono" onClick={() => setPaletaAbierta(true)} title="Buscar rápido" aria-label="Buscar rápido">
            <Icono nombre="buscar" />
          </button>
          {botonTema}
          {botonPersonajes}
          <Link className="boton-icono" to="/cambiar-contrasena" title="Cambiar contraseña" aria-label="Cambiar contraseña"><Icono nombre="llave" /></Link>
          <button type="button" className="boton-icono" onClick={cerrar} title="Salir" aria-label="Salir"><Icono nombre="salir" /></button>
        </div>
      </header>

      <aside className="menu">
        <div className="menu-cabecera">
          {marca}
          <button type="button" className="boton-icono" onClick={alternarMenu}
            title={compacto ? 'Expandir menú lateral' : 'Compactar menú lateral'}
            aria-label={compacto ? 'Expandir menú lateral' : 'Compactar menú lateral'}>
            <Icono nombre="panel" tamano={17} />
          </button>
        </div>

        {/* Navegación escritorio agrupada */}
        <nav className="nav nav-escritorio" aria-label="Menú principal">
          <span className="nav-seccion" aria-hidden="true" style={{ marginTop: 0 }}>Espacio de trabajo</span>
          {operacion.map(renderEnlace)}
          {administracion.length > 0 && (
            <>
              <span className="nav-seccion" aria-hidden="true">Administración</span>
              {administracion.map(renderEnlace)}
            </>
          )}
        </nav>

        {/* Navegación móvil inferior sin recortes */}
        <nav className="nav nav-movil" aria-label="Menú móvil">
          {barraMovilItems.map(renderEnlace)}
          {usaMasMovil && (
            <button type="button" className={`nav-enlace nav-boton ${masMovil || activoEnResto ? 'active' : ''}`}
              onClick={() => setMasMovil(m => !m)} aria-expanded={masMovil} aria-label="Más secciones">
              <Icono nombre="lista" tamano={19} />
              <span>Más</span>
            </button>
          )}
        </nav>

        <div className="menu-pie">
          <div className="persona persona-tarjeta" title={compacto ? nombre : undefined}>
            <Avatar nombre={nombre} />
            <div className="persona-datos">
              <strong>{nombre}</strong>
              <span>{usuario?.area ?? usuario?.usuario}</span>
            </div>
          </div>
          <div className="menu-botones">
            {botonTema}
            {botonPersonajes}
            <Link className="boton-icono" to="/cambiar-contrasena" title="Cambiar contraseña" aria-label="Cambiar contraseña"><Icono nombre="llave" /></Link>
            <button type="button" className="boton-icono" onClick={cerrar} title="Salir" aria-label="Salir"><Icono nombre="salir" /><span>Salir</span></button>
          </div>
        </div>
      </aside>

      <div className="marco-cuerpo">
        {/* Barra superior sobria de contexto en escritorio */}
        <header className="barra-superior">
          <div className="barra-superior-izq">
            <nav className="migas" aria-label="Ubicación actual">
              <span>Limablue</span>
              <span className="migas-sep" aria-hidden="true">/</span>
              {migas.sub ? (
                <>
                  <span>{migas.seccion}</span>
                  <span className="migas-sep" aria-hidden="true">/</span>
                  <strong>{migas.sub}</strong>
                </>
              ) : (
                <strong>{migas.seccion}</strong>
              )}
            </nav>
          </div>
          <div className="barra-superior-der">
            <button type="button" className="barra-buscador" onClick={() => setPaletaAbierta(true)} aria-label="Abrir búsqueda rápida (Ctrl+K)">
              <Icono nombre="buscar" tamano={15} />
              <span>Buscar o ir a…</span>
              <kbd className="tecla-atajo">Ctrl K</kbd>
            </button>
            {accionRapida && pathname !== accionRapida.a && (
              <Link to={accionRapida.a} className="boton boton-chico">
                <Icono nombre="mas" tamano={15} />
                {accionRapida.texto}
              </Link>
            )}
          </div>
        </header>

        <main className="contenido">
          <Outlet />
        </main>
      </div>

      <PaletaComandos abierta={paletaAbierta} alCerrar={() => setPaletaAbierta(false)} />

      {masMovil && createPortal(
        <div className="velo velo-hoja" onMouseDown={e => { if (e.target === e.currentTarget) setMasMovil(false); }}>
          <div ref={hojaMovilRef} tabIndex={-1} className="hoja-movil entrar" role="dialog" aria-modal="true" aria-label="Más secciones">
            <div className="hoja-movil-cabecera">
              <strong>Más secciones</strong>
              <button type="button" className="boton-icono" onClick={() => setMasMovil(false)} aria-label="Cerrar"><Icono nombre="x" /></button>
            </div>
            <div className="hoja-movil-lista">
              {restoMovilItems.map(renderEnlace)}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
