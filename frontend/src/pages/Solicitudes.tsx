import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, esAborto, type TicketResumen } from '../services/api';
import { hayCapaAbierta } from '../services/capas';
import { ESTADOS, PRIORIDADES, guardarLocal, hoyISO, leerLocal, verFecha, verFechaHora } from '../services/formato';
import { Avatar, Esqueleto, EstadoEtiqueta, Plazo, Vacio } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { Icono } from '../components/Icono';
import { PanelRapido, type SeleccionRapida } from '../components/PanelRapido';
import { useSesion } from '../services/sesion';

const ABIERTAS = 'nuevo,por_aprobar,requiere_info,aprobado,en_produccion,por_validar';

/** Filtros de la vista de lista. */
const FILTROS = [
  { clave: 'abiertas', texto: 'Abiertas', estados: ABIERTAS },
  { clave: 'pendientes', texto: 'Por aprobar', estados: 'nuevo,por_aprobar,requiere_info' },
  { clave: 'curso', texto: 'En curso', estados: 'aprobado,en_produccion,por_validar' },
  { clave: 'cerradas', texto: 'Cerradas', estados: 'cerrado,rechazado,duplicado,cancelado' },
  { clave: 'todas', texto: 'Todas', estados: '' },
];

/** Columnas del tablero: el recorrido de una solicitud de izquierda a derecha. */
const COLUMNAS = [
  { titulo: 'Por aprobar', tono: 'ambar', estados: ['nuevo', 'por_aprobar', 'requiere_info'] },
  { titulo: 'Aprobadas', tono: 'azul', estados: ['aprobado'] },
  { titulo: 'En producción', tono: 'violeta', estados: ['en_produccion'] },
  { titulo: 'Por validar', tono: 'turquesa', estados: ['por_validar'] },
];

const CERRADOS = ['cerrado', 'rechazado', 'duplicado', 'cancelado'];
const fechaClave = (t: TicketResumen) => (t.plazo_acordado ?? t.fecha_deseada)?.slice(0, 10) ?? null;

export function Solicitudes() {
  const { puede } = useSesion();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const vistaCruda = params.get('vista') ?? leerLocal('mkt_vista_solicitudes') ?? 'tablero';
  const vista = vistaCruda === 'lista' ? 'lista' : 'tablero';
  const filtro = FILTROS.find(f => f.clave === params.get('ver')) ?? FILTROS[0];
  const mias = params.get('mias') === '1';
  const rapido = params.get('rapido') ?? '';
  const buscado = params.get('q') ?? '';
  const [texto, setTexto] = useState(buscado);
  const [tickets, setTickets] = useState<TicketResumen[] | null>(null);
  const [error, setError] = useState('');
  const [seleccion, setSeleccion] = useState<SeleccionRapida>(null);
  const [recarga, setRecarga] = useState(0);
  const buscadorRef = useRef<HTMLInputElement>(null);

  // Atajo "/" para enfocar el buscador al instante (ignora si hay un modal o campo editable activo)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || hayCapaAbierta()) return;
      const objetivo = e.target as HTMLElement | null;
      const tag = objetivo?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || objetivo?.isContentEditable) return;
      e.preventDefault();
      buscadorRef.current?.focus();
    };
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, []);

  // Sincroniza el campo de búsqueda si la URL cambia desde fuera (ej. paleta o botón Atrás)
  useEffect(() => { setTexto(buscado); }, [buscado]);

  const cambiar = (clave: string, valor: string | null) =>
    setParams(p => { if (valor) p.set(clave, valor); else p.delete(clave); return p; }, { replace: true });

  // Buscar mientras se escribe, sin tener que presionar Enter
  useEffect(() => {
    const espera = setTimeout(() => { if (buscado !== texto.trim()) cambiar('q', texto.trim() || null); }, 300);
    return () => clearTimeout(espera);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setError('');
    const ctrl = new AbortController();
    const q = new URLSearchParams();
    const estados = vista === 'tablero' ? ABIERTAS : filtro.estados;
    if (estados) q.set('estado', estados);
    if (buscado) q.set('texto', buscado);
    if (mias) q.set('mias', '1');
    api.get<{ tickets: TicketResumen[] }>(`/tickets?${q}`, ctrl.signal)
      .then(r => setTickets(r.tickets))
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    return () => ctrl.abort();
  }, [vista, filtro.estados, buscado, mias, recarga]);

  const elegirVista = (v: string) => {
    guardarLocal('mkt_vista_solicitudes', v);
    cambiar('vista', v);
  };

  const hoy = hoyISO();
  const abiertas = useMemo(() => (tickets ?? []).filter(t => !CERRADOS.includes(t.estado)), [tickets]);
  const urgentes = abiertas.filter(t => t.prioridad === 'urgente').length;
  const atrasadas = abiertas.filter(t => { const f = fechaClave(t); return !!f && f < hoy; }).length;
  const sinAsignar = abiertas.filter(t => !t.asignado).length;

  const visibles = useMemo(() => {
    if (!tickets) return null;
    if (rapido === 'urgentes') return tickets.filter(t => !CERRADOS.includes(t.estado) && t.prioridad === 'urgente');
    if (rapido === 'atrasadas') return tickets.filter(t => { const f = fechaClave(t); return !CERRADOS.includes(t.estado) && !!f && f < hoy; });
    if (rapido === 'sin_asignar') return tickets.filter(t => !CERRADOS.includes(t.estado) && !t.asignado);
    return tickets;
  }, [tickets, rapido, hoy]);

  const alternarRapido = (clave: string) => cambiar('rapido', rapido === clave ? null : clave);

  return (
    <div className="pagina">
      <Cabecera icono="solicitudes" titulo="Solicitudes" acciones={<>
        <Link to="/solicitar" target="_blank" rel="noopener noreferrer" className="boton boton-secundario"><Icono nombre="externo" />Formulario público</Link>
        {puede('ticket.registrar') && <Link to="/solicitudes/registrar" className="boton"><Icono nombre="mas" />Registrar pedido</Link>}
      </>}>
        Lo que las áreas piden a Marketing, de la recepción al cierre.
      </Cabecera>

      <div className="barra-filtros">
        <div className="herramientas">
          <div className="botonera">
            <div className="pestanas" role="tablist" aria-label="Vista">
              <button type="button" role="tab" aria-selected={vista === 'tablero'} className={vista === 'tablero' ? 'activa' : ''} onClick={() => elegirVista('tablero')}>
                <Icono nombre="tablero" tamano={16} />Tablero
              </button>
              <button type="button" role="tab" aria-selected={vista === 'lista'} className={vista === 'lista' ? 'activa' : ''} onClick={() => elegirVista('lista')}>
                <Icono nombre="lista" tamano={16} />Lista
              </button>
            </div>
            {vista === 'lista' && (
              <div className="pestanas" role="tablist" aria-label="Estado">
                {FILTROS.map(f => (
                  <button key={f.clave} type="button" role="tab" aria-selected={f === filtro} className={f === filtro ? 'activa' : ''}
                    onClick={() => setParams(p => {
                      p.set('ver', f.clave);
                      if (f.clave === 'cerradas') p.delete('rapido');
                      return p;
                    }, { replace: true })}>
                    {f.texto}
                  </button>
                ))}
              </div>
            )}
            <label className="check">
              <input type="checkbox" checked={mias} onChange={e => cambiar('mias', e.target.checked ? '1' : null)} />
              Solo las mías
            </label>
          </div>
          <div className="entrada-icono">
            <Icono nombre="buscar" tamano={16} />
            <input ref={buscadorRef} type="search" placeholder="Buscar por código, título o nombre (/)" value={texto} onChange={e => setTexto(e.target.value)} />
          </div>
        </div>

        {/* Filtros rápidos de 1 clic cuando hay urgentes, atrasadas o sin asignar */}
        {(urgentes > 0 || atrasadas > 0 || sinAsignar > 0 || rapido) && (
          <div className="filtros-rapidos" role="group" aria-label="Filtros rápidos">
            {(urgentes > 0 || rapido === 'urgentes') && (
              <button type="button" className={`filtro-chip tono-rojo ${rapido === 'urgentes' ? 'activa' : ''}`} onClick={() => alternarRapido('urgentes')}>
                Urgentes <span className="cuenta">{urgentes}</span>
              </button>
            )}
            {(atrasadas > 0 || rapido === 'atrasadas') && (
              <button type="button" className={`filtro-chip tono-ambar ${rapido === 'atrasadas' ? 'activa' : ''}`} onClick={() => alternarRapido('atrasadas')}>
                Atrasadas <span className="cuenta">{atrasadas}</span>
              </button>
            )}
            {(sinAsignar > 0 || rapido === 'sin_asignar') && (
              <button type="button" className={`filtro-chip tono-azul ${rapido === 'sin_asignar' ? 'activa' : ''}`} onClick={() => alternarRapido('sin_asignar')}>
                Sin asignar <span className="cuenta">{sinAsignar}</span>
              </button>
            )}
            {rapido && (
              <button type="button" className="boton-texto" style={{ fontSize: '.84rem' }} onClick={() => cambiar('rapido', null)}>
                Quitar filtro
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}
      {visibles === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {!!visibles?.length && (
        <Resumen partes={[
          contar(visibles.length, vista === 'tablero' ? 'solicitud abierta' : 'solicitud', vista === 'tablero' ? 'solicitudes abiertas' : 'solicitudes'),
          urgentes > 0 && !rapido && contar(urgentes, 'urgente', 'urgentes'),
          atrasadas > 0 && !rapido && contar(atrasadas, 'atrasada', 'atrasadas'),
          sinAsignar > 0 && !rapido && `${sinAsignar} sin responsable`,
        ]} />
      )}

      {visibles && vista === 'tablero' && (
        <div className="tablero entrar">
          {COLUMNAS.map(col => {
            const fichas = visibles.filter(t => col.estados.includes(t.estado));
            return (
              <section key={col.titulo} className={`columna tono-${col.tono}`} aria-label={col.titulo}>
                <div className="columna-titulo"><span>{col.titulo}</span><span>{fichas.length}</span></div>
                {fichas.length === 0 && <p className="columna-vacia">Nada por aquí</p>}
                {fichas.map(t => <Ficha key={t.id} t={t} alVistaRapida={codigo => setSeleccion({ tipo: 'ticket', codigo })} />)}
              </section>
            );
          })}
        </div>
      )}

      {visibles && vista === 'lista' && (visibles.length === 0 ? (
        <div className="tarjeta">
          <Vacio personaje={buscado ? 'ramiro' : 'rex'} titulo="No hay solicitudes con este filtro" icono={<Icono nombre="solicitudes" tamano={40} />}>
            Pruebe con otra pestaña o borre la búsqueda.
          </Vacio>
        </div>
      ) : (
        <div className="tabla-envoltura entrar">
          <table className="tabla">
            <thead>
              <tr><th>Código</th><th>Solicitud</th><th>Prioridad</th><th>Para cuándo</th><th>Responsable</th><th>Estado</th><th>Recibida</th><th aria-label="Vista rápida" /></tr>
            </thead>
            <tbody>
              {visibles.map(t => (
                <tr key={t.id} className="fila-clic" onClick={() => navegar(`/solicitudes/${t.codigo}`)}>
                  <td><Link className="codigo" to={`/solicitudes/${t.codigo}`} onClick={e => e.stopPropagation()}>{t.codigo}</Link></td>
                  <td>
                    <div className="celda-titulo">{t.titulo}</div>
                    <div className="celda-nota">{t.area}{t.sede ? ` · ${t.sede}` : ''}</div>
                  </td>
                  <td><Prioridad valor={t.prioridad} siempre /></td>
                  <td><Plazo fecha={fechaClave(t)} texto={verFecha(fechaClave(t))} cerrado={CERRADOS.includes(t.estado)} /></td>
                  <td>{t.asignado ? <span className="celda-persona"><Avatar nombre={t.asignado} chico />{t.asignado}</span> : <span className="tenue">Sin asignar</span>}</td>
                  <td><EstadoEtiqueta estado={t.estado} texto={ESTADOS[t.estado] ?? t.estado} /></td>
                  <td className="tenue sin-corte">{verFechaHora(t.creado_en)}</td>
                  <td className="celda-acciones" onClick={e => e.stopPropagation()}>
                    <button type="button" className="boton-vista-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
                      onClick={() => setSeleccion({ tipo: 'ticket', codigo: t.codigo })}>
                      <Icono nombre="ojo" tamano={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <PanelRapido seleccion={seleccion} alCerrar={() => setSeleccion(null)} alCambiar={() => setRecarga(n => n + 1)} />
    </div>
  );
}

export function Prioridad({ valor, siempre }: { valor: string; siempre?: boolean }) {
  if (valor === 'urgente') return <span className="chip chip-rojo">Urgente</span>;
  if (valor === 'alta') return <span className="chip chip-ambar">Alta</span>;
  return siempre ? <span className="tenue">{PRIORIDADES[valor]}</span> : null;
}

/** Tarjeta de una solicitud en el tablero. */
export function Ficha({ t, alVistaRapida }: { t: TicketResumen; alVistaRapida?: (codigo: string) => void }) {
  const fecha = fechaClave(t);
  const vencida = !!fecha && fecha < hoyISO();
  return (
    <div className={`ficha-envoltura ${t.prioridad === 'urgente' ? 'ficha-urgente' : t.prioridad === 'alta' ? 'ficha-alta' : ''}`}>
      <Link to={`/solicitudes/${t.codigo}`} className="ficha">
        <div className="ficha-cabecera">
          <span className="codigo">{t.codigo}</span>
          {t.estado === 'requiere_info' ? <span className="chip chip-rojo">Falta información</span> : <Prioridad valor={t.prioridad} />}
        </div>
        <div className="ficha-titulo">{t.titulo}</div>
        <div className="tenue" style={{ fontSize: '.84rem' }}>{t.area}{t.sede ? ` · ${t.sede}` : ''}{t.area_destino ? ` → ${t.area_destino}` : ''}</div>
        <div className="ficha-pie">
          <span>{t.asignado ? <><Avatar nombre={t.asignado} chico />{t.asignado.split(' ')[0]}</> : 'Sin asignar'}</span>
          {fecha && <span className={vencida ? 'texto-alerta' : ''}><Icono nombre="calendario" tamano={14} />{verFecha(fecha)}</span>}
        </div>
      </Link>
      {alVistaRapida && (
        <button type="button" className="ficha-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
          onClick={() => alVistaRapida(t.codigo)}>
          <Icono nombre="ojo" tamano={15} />
        </button>
      )}
    </div>
  );
}
