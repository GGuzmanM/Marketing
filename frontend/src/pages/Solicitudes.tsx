import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, type TicketResumen } from '../services/api';
import { ESTADOS, PRIORIDADES, verFecha, verFechaHora } from '../services/formato';
import { Avatar, Esqueleto, EstadoEtiqueta, Plazo, Vacio } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { Icono } from '../components/Icono';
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

const hoy = () => new Date().toLocaleDateString('en-CA');
const fechaClave = (t: TicketResumen) => (t.plazo_acordado ?? t.fecha_deseada)?.slice(0, 10) ?? null;

export function Solicitudes() {
  const { puede } = useSesion();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') ?? localStorage.getItem('mkt_vista_solicitudes') ?? 'tablero';
  const filtro = FILTROS.find(f => f.clave === params.get('ver')) ?? FILTROS[0];
  const mias = params.get('mias') === '1';
  const [texto, setTexto] = useState(params.get('q') ?? '');
  const [tickets, setTickets] = useState<TicketResumen[] | null>(null);
  const [error, setError] = useState('');

  const cambiar = (clave: string, valor: string | null) =>
    setParams(p => { if (valor) p.set(clave, valor); else p.delete(clave); return p; }, { replace: true });

  // Buscar mientras se escribe, sin tener que presionar Enter
  useEffect(() => {
    const espera = setTimeout(() => { if ((params.get('q') ?? '') !== texto.trim()) cambiar('q', texto.trim() || null); }, 300);
    return () => clearTimeout(espera);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setError('');
    const q = new URLSearchParams();
    const estados = vista === 'tablero' ? ABIERTAS : filtro.estados;
    if (estados) q.set('estado', estados);
    if (params.get('q')) q.set('texto', params.get('q')!);
    if (mias) q.set('mias', '1');
    let vigente = true;
    api.get<{ tickets: TicketResumen[] }>(`/tickets?${q}`)
      .then(r => { if (vigente) setTickets(r.tickets); })
      .catch(e => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [params, vista]); // eslint-disable-line react-hooks/exhaustive-deps

  const elegirVista = (v: string) => {
    localStorage.setItem('mkt_vista_solicitudes', v);
    cambiar('vista', v);
  };

  const abiertas = (tickets ?? []).filter(t => !CERRADOS.includes(t.estado));
  const urgentes = abiertas.filter(t => t.prioridad === 'urgente').length;
  const atrasadas = abiertas.filter(t => { const f = fechaClave(t); return !!f && f < hoy(); }).length;
  const sinAsignar = abiertas.filter(t => !t.asignado).length;

  return (
    <div className="pagina">
      <Cabecera icono="solicitudes" titulo="Solicitudes" acciones={<>
        <Link to="/solicitar" target="_blank" className="boton boton-secundario"><Icono nombre="externo" />Formulario público</Link>
        {puede('ticket.registrar') && <Link to="/solicitudes/registrar" className="boton"><Icono nombre="mas" />Registrar pedido</Link>}
      </>}>
        Lo que las áreas piden a Marketing, de la recepción al cierre.
      </Cabecera>

      <div className="herramientas">
        <div className="botonera">
          <div className="pestanas" role="tablist" aria-label="Vista">
            <button className={vista === 'tablero' ? 'activa' : ''} onClick={() => elegirVista('tablero')}><Icono nombre="tablero" tamano={16} />Tablero</button>
            <button className={vista === 'lista' ? 'activa' : ''} onClick={() => elegirVista('lista')}><Icono nombre="lista" tamano={16} />Lista</button>
          </div>
          {vista === 'lista' && (
            <div className="pestanas">
              {FILTROS.map(f => (
                <button key={f.clave} className={f === filtro ? 'activa' : ''} onClick={() => cambiar('ver', f.clave)}>{f.texto}</button>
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
          <input type="search" placeholder="Buscar por código, título o nombre" value={texto} onChange={e => setTexto(e.target.value)} />
        </div>
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}
      {tickets === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {!!tickets?.length && (
        <Resumen partes={[
          contar(tickets.length, vista === 'tablero' ? 'solicitud abierta' : 'solicitud', vista === 'tablero' ? 'solicitudes abiertas' : 'solicitudes'),
          urgentes > 0 && contar(urgentes, 'urgente', 'urgentes'),
          atrasadas > 0 && contar(atrasadas, 'atrasada', 'atrasadas'),
          sinAsignar > 0 && `${sinAsignar} sin responsable`,
        ]} />
      )}

      {tickets && vista === 'tablero' && (
        <div className="tablero entrar">
          {COLUMNAS.map(col => {
            const fichas = tickets.filter(t => col.estados.includes(t.estado));
            return (
              <section key={col.titulo} className={`columna tono-${col.tono}`} aria-label={col.titulo}>
                <div className="columna-titulo"><span>{col.titulo}</span><span>{fichas.length}</span></div>
                {fichas.length === 0 && <p className="columna-vacia">Nada por aquí</p>}
                {fichas.map(t => <Ficha key={t.id} t={t} />)}
              </section>
            );
          })}
        </div>
      )}

      {tickets && vista === 'lista' && (tickets.length === 0 ? (
        <div className="tarjeta">
          <Vacio personaje="rex" titulo="No hay solicitudes con este filtro" icono={<Icono nombre="solicitudes" tamano={40} />}>
            Pruebe con otra pestaña o borre la búsqueda.
          </Vacio>
        </div>
      ) : (
        <div className="tabla-envoltura entrar">
          <table className="tabla">
            <thead>
              <tr><th>Código</th><th>Solicitud</th><th>Prioridad</th><th>Para cuándo</th><th>Responsable</th><th>Estado</th><th>Recibida</th></tr>
            </thead>
            <tbody>
              {tickets.map(t => (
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export function Prioridad({ valor, siempre }: { valor: string; siempre?: boolean }) {
  if (valor === 'urgente') return <span className="chip chip-rojo">Urgente</span>;
  if (valor === 'alta') return <span className="chip chip-ambar">Alta</span>;
  return siempre ? <span className="tenue">{PRIORIDADES[valor]}</span> : null;
}

/** Tarjeta de una solicitud en el tablero. */
export function Ficha({ t }: { t: TicketResumen }) {
  const fecha = fechaClave(t);
  const vencida = !!fecha && fecha < hoy();
  return (
    <Link to={`/solicitudes/${t.codigo}`} className={`ficha ${t.prioridad === 'urgente' ? 'ficha-urgente' : t.prioridad === 'alta' ? 'ficha-alta' : ''}`}>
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
  );
}
