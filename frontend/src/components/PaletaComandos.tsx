import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api, esAborto, type TicketResumen, type TrabajoResumen } from '../services/api';
import { useCapaModal } from '../services/capas';
import { ESTADOS, ESTADOS_TRABAJO } from '../services/formato';
import { useSesion } from '../services/sesion';
import { useTema } from '../services/tema';
import { Icono, type NombreIcono } from './Icono';
import { usePersonajes } from './Personaje';

interface AccionPaleta {
  id: string;
  titulo: string;
  subtitulo?: string;
  grupo: 'Coincidencias' | 'Ir a' | 'Acciones rápidas' | 'Preferencias';
  icono: NombreIcono;
  palabras?: string;
  ejecutar: () => void;
}

const REGEX_TICKET = /^TK-\d{4}-\d{5}$/i;
const REGEX_TRABAJO = /^TR-\d{4}-\d{5}$/i;

/** Paleta de comandos (Ctrl+K) con búsqueda en vivo de solicitudes, trabajos, códigos y pantallas. */
export function PaletaComandos({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
  const { puede } = useSesion();
  const { tema, alternar: alternarTema } = useTema();
  const personajes = usePersonajes();
  const navegar = useNavigate();
  const [busqueda, setBusqueda] = useState('');
  const [indice, setIndice] = useState(0);
  const [vivos, setVivos] = useState<{ tickets: TicketResumen[]; trabajos: TrabajoResumen[] }>({ tickets: [], trabajos: [] });
  const [buscandoVivos, setBuscandoVivos] = useState(false);
  const entradaRef = useRef<HTMLInputElement>(null);
  const paletaRef = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  useCapaModal(abierta, paletaRef, alCerrar, { autoFoco: false });

  useEffect(() => {
    if (!abierta) return;
    setBusqueda('');
    setIndice(0);
    setVivos({ tickets: [], trabajos: [] });
    requestAnimationFrame(() => entradaRef.current?.focus());
  }, [abierta]);

  // Búsqueda en vivo en solicitudes y trabajos a partir de 2 caracteres
  useEffect(() => {
    if (!abierta) return;
    const q = busqueda.trim();
    if (q.length < 2) {
      setVivos({ tickets: [], trabajos: [] });
      setBuscandoVivos(false);
      return;
    }
    const ctrl = new AbortController();
    setBuscandoVivos(true);
    const espera = setTimeout(() => {
      const tareas: Promise<void>[] = [];
      let tickets: TicketResumen[] = [];
      let trabajos: TrabajoResumen[] = [];
      if (puede('ticket.ver')) {
        tareas.push(
          api.get<{ tickets: TicketResumen[] }>(`/tickets?texto=${encodeURIComponent(q)}`, ctrl.signal)
            .then(r => { tickets = r.tickets.slice(0, 4); })
            .catch(e => { if (!esAborto(e)) tickets = []; }),
        );
      }
      if (puede('trabajo.ver')) {
        tareas.push(
          api.get<{ trabajos: TrabajoResumen[] }>(`/trabajos?texto=${encodeURIComponent(q)}`, ctrl.signal)
            .then(r => { trabajos = r.trabajos.slice(0, 4); })
            .catch(e => { if (!esAborto(e)) trabajos = []; }),
        );
      }
      void Promise.all(tareas).then(() => {
        if (!ctrl.signal.aborted) {
          setVivos({ tickets, trabajos });
          setBuscandoVivos(false);
        }
      });
    }, 200);
    return () => {
      clearTimeout(espera);
      ctrl.abort();
    };
  }, [abierta, busqueda, puede]);

  const base = useMemo<AccionPaleta[]>(() => {
    const ir = (ruta: string) => () => { alCerrar(); navegar(ruta); };
    const lista: AccionPaleta[] = [
      { id: 'inicio', titulo: 'Inicio', subtitulo: 'Resumen del día y pendientes', grupo: 'Ir a', icono: 'inicio', palabras: 'home portada dashboard', ejecutar: ir('/') },
    ];
    if (puede('ticket.ver')) {
      lista.push({ id: 'solicitudes', titulo: 'Solicitudes', subtitulo: 'Bandeja y tablero de pedidos', grupo: 'Ir a', icono: 'solicitudes', palabras: 'tickets pedidos bandeja', ejecutar: ir('/solicitudes') });
    }
    if (puede('trabajo.ver')) {
      lista.push(
        { id: 'trabajos', titulo: 'Trabajos', subtitulo: 'Piezas en producción y guiones', grupo: 'Ir a', icono: 'trabajos', palabras: 'piezas produccion kanban guiones', ejecutar: ir('/trabajos') },
        { id: 'aprobaciones', titulo: 'Por aprobar', subtitulo: 'Revisiones pendientes de decisión', grupo: 'Ir a', icono: 'aprobar', palabras: 'revisiones decidir aprobar', ejecutar: ir('/aprobaciones') },
        { id: 'actividades', titulo: 'Actividades', subtitulo: 'Calendario semanal y horas', grupo: 'Ir a', icono: 'calendario', palabras: 'grabaciones reuniones horas semana', ejecutar: ir('/actividades') },
        { id: 'flujos', titulo: 'Flujos de trabajo', subtitulo: 'Etapas y niveles de aprobación', grupo: 'Ir a', icono: 'flujo', palabras: 'plantillas etapas', ejecutar: ir('/flujos') },
      );
    }
    if (puede('trabajo.ver', 'reporte.ver')) {
      lista.push({ id: 'resumen', titulo: 'Resumen por persona', subtitulo: 'Trabajos, versiones, decisiones y horas de cada quien', grupo: 'Ir a', icono: 'grafica', palabras: 'reporte equipo carga horas aprobaciones versiones', ejecutar: ir('/resumen') });
    }
    if (puede('catalogo.gestionar', 'trabajo.crear')) {
      lista.push({ id: 'catalogos', titulo: 'Catálogos', subtitulo: 'Áreas, sedes, piezas y canales', grupo: 'Ir a', icono: 'catalogos', palabras: 'listas areas sedes', ejecutar: ir('/catalogos') });
    }
    if (puede('usuario.gestionar')) {
      lista.push(
        { id: 'usuarios', titulo: 'Usuarios', subtitulo: 'Personas, cuentas y roles', grupo: 'Ir a', icono: 'usuarios', palabras: 'personas cuentas roles ti', ejecutar: ir('/usuarios') },
        { id: 'almacenamiento', titulo: 'Archivos (NAS)', subtitulo: 'Estado del servidor de archivos', grupo: 'Ir a', icono: 'disco', palabras: 'nas disco almacenamiento', ejecutar: ir('/almacenamiento') },
      );
    }
    if (puede('usuario.gestionar', 'ticket.aprobar')) {
      lista.push({ id: 'delegaciones', titulo: 'Delegaciones', subtitulo: 'Reemplazos temporales de aprobación', grupo: 'Ir a', icono: 'delegaciones', palabras: 'vacaciones reemplazo', ejecutar: ir('/delegaciones') });
    }
    if (puede('auditoria.ver')) {
      lista.push({ id: 'auditoria', titulo: 'Auditoría', subtitulo: 'Cambios en datos y eventos de seguridad', grupo: 'Ir a', icono: 'auditoria', palabras: 'logs historial seguridad', ejecutar: ir('/auditoria') });
    }

    if (puede('ticket.registrar')) {
      lista.push({ id: 'registrar-pedido', titulo: 'Registrar pedido', subtitulo: 'Pedido verbal o interno de Marketing', grupo: 'Acciones rápidas', icono: 'mas', palabras: 'nuevo ticket solicitud', ejecutar: ir('/solicitudes/registrar') });
    }
    if (puede('trabajo.crear')) {
      lista.push({ id: 'nuevo-trabajo', titulo: 'Nuevo trabajo', subtitulo: 'Abrir una pieza nueva en producción', grupo: 'Acciones rápidas', icono: 'mas', palabras: 'crear pieza trabajo', ejecutar: ir('/trabajos/nuevo') });
    }
    if (puede('trabajo.ver')) {
      lista.push({ id: 'buscar-guiones', titulo: 'Buscar en guiones', subtitulo: 'Buscar texto dentro de los guiones', grupo: 'Acciones rápidas', icono: 'guion', palabras: 'texto guion buscar', ejecutar: ir('/trabajos?vista=guiones') });
    }
    lista.push(
      { id: 'tema', titulo: tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro', grupo: 'Preferencias', icono: tema === 'oscuro' ? 'sol' : 'luna', palabras: 'dark light modo color', ejecutar: () => { alternarTema(); alCerrar(); } },
      { id: 'personajes', titulo: personajes.visibles ? 'Ocultar personajes de Limablue' : 'Mostrar personajes de Limablue', grupo: 'Preferencias', icono: 'cara', palabras: 'mascotas ilustraciones', ejecutar: () => { personajes.alternar(); alCerrar(); } },
      { id: 'clave', titulo: 'Cambiar contraseña', grupo: 'Preferencias', icono: 'llave', palabras: 'password clave seguridad', ejecutar: ir('/cambiar-contrasena') },
    );
    return lista;
  }, [puede, tema, personajes, navegar, alCerrar, alternarTema]);

  const resultados = useMemo(() => {
    const q = busqueda.trim();
    const qLow = q.toLowerCase();
    const directos: AccionPaleta[] = [];
    if (REGEX_TICKET.test(q) && puede('ticket.ver')) {
      const cod = q.toUpperCase();
      directos.push({ id: `ir-${cod}`, titulo: `Abrir solicitud ${cod}`, subtitulo: 'Ir directo al detalle', grupo: 'Ir a', icono: 'solicitudes', ejecutar: () => { alCerrar(); navegar(`/solicitudes/${cod}`); } });
    }
    if (REGEX_TRABAJO.test(q) && puede('trabajo.ver')) {
      const cod = q.toUpperCase();
      directos.push({ id: `ir-${cod}`, titulo: `Abrir trabajo ${cod}`, subtitulo: 'Ir directo al detalle', grupo: 'Ir a', icono: 'trabajos', ejecutar: () => { alCerrar(); navegar(`/trabajos/${cod}`); } });
    }

    const coincidencias: AccionPaleta[] = [];
    for (const tr of vivos.trabajos) {
      coincidencias.push({
        id: `live-tr-${tr.id}`,
        titulo: `${tr.codigo} · ${tr.titulo}`,
        subtitulo: `${ESTADOS_TRABAJO[tr.estado] ?? tr.estado}${tr.etapa_actual ? ` · ${tr.etapa_actual}` : ''} · ${tr.responsable}`,
        grupo: 'Coincidencias',
        icono: 'trabajos',
        ejecutar: () => { alCerrar(); navegar(`/trabajos/${tr.codigo}`); },
      });
    }
    for (const tk of vivos.tickets) {
      coincidencias.push({
        id: `live-tk-${tk.id}`,
        titulo: `${tk.codigo} · ${tk.titulo}`,
        subtitulo: `${ESTADOS[tk.estado] ?? tk.estado} · ${tk.area}`,
        grupo: 'Coincidencias',
        icono: 'solicitudes',
        ejecutar: () => { alCerrar(); navegar(`/solicitudes/${tk.codigo}`); },
      });
    }

    if (q.length >= 2 && puede('ticket.ver') && !REGEX_TRABAJO.test(q)) {
      directos.push({ id: 'buscar-tk', titulo: `Ver todo "${q}" en Solicitudes`, grupo: 'Acciones rápidas', icono: 'buscar', ejecutar: () => { alCerrar(); navegar(`/solicitudes?vista=lista&ver=todas&q=${encodeURIComponent(q)}`); } });
    }
    if (q.length >= 2 && puede('trabajo.ver') && !REGEX_TICKET.test(q)) {
      directos.push({ id: 'buscar-tr', titulo: `Ver todo "${q}" en Trabajos`, grupo: 'Acciones rápidas', icono: 'buscar', ejecutar: () => { alCerrar(); navegar(`/trabajos?vista=lista&ver=todos&q=${encodeURIComponent(q)}`); } });
    }
    const filtrados = qLow
      ? base.filter(a => `${a.titulo} ${a.subtitulo ?? ''} ${a.palabras ?? ''}`.toLowerCase().includes(qLow))
      : base;
    return [...coincidencias, ...directos, ...filtrados];
  }, [busqueda, base, vivos, puede, alCerrar, navegar]);

  useEffect(() => { setIndice(0); }, [busqueda, vivos]);

  useEffect(() => {
    if (!abierta) return;
    const activa = listaRef.current?.querySelector<HTMLElement>('.paleta-item.activa');
    activa?.scrollIntoView({ block: 'nearest' });
  }, [indice, abierta]);

  if (!abierta) return null;

  const manejarTecla = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndice(i => (resultados.length ? (i + 1) % resultados.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndice(i => (resultados.length ? (i - 1 + resultados.length) % resultados.length : 0)); }
    else if (e.key === 'Enter' && resultados[indice]) { e.preventDefault(); resultados[indice].ejecutar(); }
  };

  return createPortal(
    <div className="velo velo-paleta" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <div ref={paletaRef} tabIndex={-1} className="paleta entrar" role="dialog" aria-modal="true" aria-label="Búsqueda rápida y comandos" onKeyDown={manejarTecla}>
        <div className="paleta-buscador">
          <Icono nombre="buscar" tamano={18} />
          <input ref={entradaRef} type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar solicitud, trabajo, código (TK/TR) o pantalla…" aria-label="Buscar comando o código" />
          {buscandoVivos && <span className="paleta-estado">Buscando…</span>}
          <kbd className="tecla-atajo">Esc</kbd>
        </div>
        <div ref={listaRef} className="paleta-lista" role="listbox">
          {resultados.length === 0 ? (
            <p className="tenue" style={{ padding: '1.25rem', textAlign: 'center', margin: 0 }}>No hay coincidencias para "{busqueda}".</p>
          ) : resultados.map((item, i) => (
            <button key={item.id} type="button" role="option" aria-selected={i === indice}
              className={`paleta-item ${i === indice ? 'activa' : ''}`}
              onMouseEnter={() => setIndice(i)} onClick={item.ejecutar}>
              <span className="paleta-icono"><Icono nombre={item.icono} tamano={17} /></span>
              <span className="paleta-texto">
                <strong>{item.titulo}</strong>
                {item.subtitulo && <span className="tenue">{item.subtitulo}</span>}
              </span>
              <span className="paleta-grupo">{item.grupo}</span>
            </button>
          ))}
        </div>
        <div className="paleta-pie tenue">
          <span><kbd className="tecla-atajo">↑</kbd><kbd className="tecla-atajo">↓</kbd> mover</span>
          <span><kbd className="tecla-atajo">↵</kbd> abrir</span>
          <span><kbd className="tecla-atajo">Ctrl</kbd>+<kbd className="tecla-atajo">K</kbd> abrir en cualquier pantalla</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
