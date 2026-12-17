import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, esAborto, mensajeDe, type Catalogos, type TicketDetalle, type TrabajoDetalle, type TrabajoResumen } from '../services/api';
import { ESTADOS, ESTADOS_TRABAJO, PRIORIDADES, verFecha, verFechaHora } from '../services/formato';
import { useSesion } from '../services/sesion';
import { AccionesTicket } from './AccionesTicket';
import { ListaArchivos } from './Archivos';
import { useAvisos } from './Avisos';
import { Avatar, Equipo, Esqueleto, EstadoEtiqueta, Plazo } from './Campo';
import { CodigoCopiable, GuiaTicket, GuiaTrabajo } from './GuiaProceso';
import { Icono } from './Icono';
import { Pasos } from './Pasos';

export type SeleccionRapida =
  | { tipo: 'ticket'; codigo: string }
  | { tipo: 'trabajo'; codigo: string }
  | null;

/**
 * Cajón lateral de vista rápida: permite revisar detalles, ver el siguiente paso
 * del flujo y ejecutar acciones clave sin salir del tablero o perder los filtros.
 */
export function PanelRapido({ seleccion, alCerrar, alCambiar }: {
  seleccion: SeleccionRapida;
  alCerrar: () => void;
  alCambiar: () => void;
}) {
  const { puede, refrescarResumen } = useSesion();
  const avisar = useAvisos();
  const [ticket, setTicket] = useState<TicketDetalle | null>(null);
  const [trabajosTicket, setTrabajosTicket] = useState<TrabajoResumen[]>([]);
  const [trabajo, setTrabajo] = useState<TrabajoDetalle | null>(null);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    if (!seleccion) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    if (seleccion.tipo === 'ticket') {
      setTrabajo(null);
      api.get<TicketDetalle>(`/tickets/${seleccion.codigo}`, ctrl.signal)
        .then(d => { if (!ctrl.signal.aborted) setTicket(d); })
        .catch(e => { if (!esAborto(e)) setError(mensajeDe(e)); });
      if (puede('trabajo.ver')) {
        api.get<{ trabajos: TrabajoResumen[] }>(`/trabajos?ticket=${seleccion.codigo}`, ctrl.signal)
          .then(r => { if (!ctrl.signal.aborted) setTrabajosTicket(r.trabajos); })
          .catch(() => { if (!ctrl.signal.aborted) setTrabajosTicket([]); });
      }
      api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(setCatalogos).catch(() => {});
    } else {
      setTicket(null);
      setTrabajosTicket([]);
      api.get<TrabajoDetalle>(`/trabajos/${seleccion.codigo}`, ctrl.signal)
        .then(d => { if (!ctrl.signal.aborted) setTrabajo(d); })
        .catch(e => { if (!esAborto(e)) setError(mensajeDe(e)); });
    }
  }, [seleccion, puede]);

  useEffect(() => {
    if (!seleccion) {
      setTicket(null);
      setTrabajo(null);
      setError('');
      return;
    }
    setTicket(null);
    setTrabajo(null);
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [seleccion, cargar]);

  // Cierre con Escape y bloqueo de scroll del fondo
  useEffect(() => {
    if (!seleccion) return;
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', alTecla);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', alTecla);
    };
  }, [seleccion, alCerrar]);

  if (!seleccion) return null;

  const rutaCompleta = seleccion.tipo === 'ticket'
    ? `/solicitudes/${seleccion.codigo}`
    : `/trabajos/${seleccion.codigo}`;

  const ejecutarAccionTrabajo = async (accion: 'iniciar' | 'reanudar', hecho: string) => {
    if (!trabajo || ocupado) return;
    setOcupado(true);
    try {
      await api.post(`/trabajos/${trabajo.codigo}/acciones/${accion}`, {});
      avisar(hecho);
      void refrescarResumen();
      alCambiar();
      cargar();
    } catch (err) {
      avisar(mensajeDe(err), 'error');
    } finally {
      setOcupado(false);
    }
  };

  return createPortal(
    <div className="velo velo-panel" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <aside className="panel-rapido" role="dialog" aria-modal="true"
        aria-label={seleccion.tipo === 'ticket' ? `Vista rápida de solicitud ${seleccion.codigo}` : `Vista rápida de trabajo ${seleccion.codigo}`}>
        <header className="panel-rapido-cabecera">
          <div className="botonera" style={{ gap: '.45rem' }}>
            <CodigoCopiable codigo={seleccion.codigo} />
            {ticket && <EstadoEtiqueta estado={ticket.estado} texto={ESTADOS[ticket.estado] ?? ticket.estado} />}
            {trabajo && <EstadoEtiqueta estado={`t-${trabajo.estado}`} texto={ESTADOS_TRABAJO[trabajo.estado] ?? trabajo.estado} />}
          </div>
          <div className="botonera" style={{ gap: '.35rem' }}>
            <Link to={rutaCompleta} className="boton boton-chico boton-secundario" onClick={alCerrar}>
              Abrir completo <Icono nombre="flecha" tamano={14} />
            </Link>
            <button type="button" className="boton-icono" onClick={alCerrar} aria-label="Cerrar vista rápida" title="Cerrar (Esc)">
              <Icono nombre="x" />
            </button>
          </div>
        </header>

        <div className="panel-rapido-cuerpo">
          {error && <p className="aviso aviso-error">{error}</p>}
          {!error && !ticket && !trabajo && <Esqueleto lineas={7} />}

          {ticket && (
            <>
              <div>
                <h2 className="panel-rapido-titulo">{ticket.titulo}</h2>
                <p className="tenue" style={{ margin: '.2rem 0 0', fontSize: '.86rem' }}>
                  {ticket.solicitante_nombre} · {ticket.area}{ticket.sede ? ` · ${ticket.sede}` : ''} · {verFechaHora(ticket.creado_en)}
                </p>
              </div>

              <div className="panel-rapido-bloque">
                <Pasos estado={ticket.estado} />
              </div>

              <GuiaTicket estado={ticket.estado} />

              <AccionesTicket t={ticket} catalogos={catalogos} alCambiar={() => { alCambiar(); cargar(); }} />

              <div className="panel-rapido-bloque">
                <h3>Pedido</h3>
                <p className="texto-largo" style={{ fontSize: '.9rem', margin: '.35rem 0 .75rem' }}>{ticket.descripcion}</p>
                <dl className="datos" style={{ marginBottom: 0 }}>
                  <dt>Prioridad</dt><dd className={ticket.prioridad === 'urgente' ? 'texto-alerta' : ''}>{PRIORIDADES[ticket.prioridad]}</dd>
                  <dt>Tipo de pieza</dt><dd>{ticket.tipo_pieza ?? 'Sin definir'}</dd>
                  <dt>Para cuándo</dt><dd><Plazo fecha={(ticket.plazo_acordado ?? ticket.fecha_deseada)?.slice(0, 10) ?? null} texto={verFecha(ticket.plazo_acordado ?? ticket.fecha_deseada)} /></dd>
                  <dt>Lo atiende</dt>
                  <dd>
                    {ticket.area_destino ?? 'Por definir'}
                    {ticket.asignado && <span className="celda-persona" style={{ marginTop: '.25rem' }}><Avatar nombre={ticket.asignado} chico />{ticket.asignado}</span>}
                  </dd>
                </dl>
              </div>

              {puede('trabajo.ver') && (trabajosTicket.length > 0 || (puede('trabajo.crear') && ['aprobado', 'en_produccion'].includes(ticket.estado))) && (
                <div className="panel-rapido-bloque">
                  <div className="titulo-seccion" style={{ marginBottom: '.45rem' }}>
                    <h3>Trabajos vinculados{trabajosTicket.length > 0 ? ` · ${trabajosTicket.length}` : ''}</h3>
                    {puede('trabajo.crear') && ['aprobado', 'en_produccion'].includes(ticket.estado) && (
                      <Link to={`/trabajos/nuevo?ticket=${ticket.codigo}`} className="boton boton-chico" onClick={alCerrar}>
                        <Icono nombre="mas" tamano={14} />Crear trabajo
                      </Link>
                    )}
                  </div>
                  {trabajosTicket.length === 0 ? (
                    <p className="tenue" style={{ margin: 0, fontSize: '.86rem' }}>Sin trabajos abiertos todavía.</p>
                  ) : (
                    <ul className="lista">
                      {trabajosTicket.map(tr => (
                        <li key={tr.id}>
                          <Link to={`/trabajos/${tr.codigo}`} onClick={alCerrar} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                            <span style={{ minWidth: 0 }}>
                              <span className="lista-titulo" style={{ display: 'block', fontWeight: 600 }}>{tr.titulo}</span>
                              <span className="tenue" style={{ fontSize: '.8rem' }}>{tr.codigo} · {tr.responsable}</span>
                            </span>
                            <EstadoEtiqueta estado={`t-${tr.estado}`} texto={ESTADOS_TRABAJO[tr.estado] ?? tr.estado} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {ticket.archivos.length > 0 && (
                <div className="panel-rapido-bloque">
                  <h3 style={{ marginBottom: '.5rem' }}>Adjuntos · {ticket.archivos.length}</h3>
                  <ListaArchivos archivos={ticket.archivos} puedeDescargar={puede('archivo.descargar_original')} />
                </div>
              )}
            </>
          )}

          {trabajo && (() => {
            const etapaAct = trabajo.etapas.find(e => e.id === trabajo.etapa_actual_id) ?? null;
            const correccion = trabajo.estado === 'por_corregir'
              ? trabajo.etapas.flatMap(e => e.versiones.flatMap(v => v.decisiones)).filter(d => d.decision !== 'aprobado').sort((a, b) => b.id - a.id)[0]
              : null;
            return (
              <>
                <div>
                  <h2 className="panel-rapido-titulo">{trabajo.titulo}</h2>
                  <p className="tenue" style={{ margin: '.2rem 0 0', fontSize: '.86rem' }}>
                    {trabajo.plantilla}{trabajo.tipo_pieza ? ` · ${trabajo.tipo_pieza}` : ''}
                    {trabajo.ticket_codigo ? <> · Solicitud <Link className="codigo" to={`/solicitudes/${trabajo.ticket_codigo}`} onClick={alCerrar}>{trabajo.ticket_codigo}</Link></> : null}
                  </p>
                </div>

                <div className="panel-rapido-bloque">
                  <ol className="pasos pasos-etapas" aria-label="Etapas del trabajo">
                    {trabajo.etapas.map(e => {
                      const hecha = e.estado === 'aprobada';
                      const actual = e.id === trabajo.etapa_actual_id && !['pendiente', 'aprobado', 'publicado', 'entregado', 'descartado'].includes(trabajo.estado);
                      return (
                        <li key={e.id} className={`paso ${hecha ? 'paso-hecho' : actual ? 'paso-actual' : ''} ${e.estado === 'omitida' ? 'paso-omitido' : ''}`}>
                          <span>{e.nombre}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <GuiaTrabajo estado={trabajo.estado} etapaActual={etapaAct?.nombre} tieneRevision={!!trabajo.revision} />

                {(trabajo.acciones.includes('iniciar') || trabajo.acciones.includes('reanudar') || !!trabajo.revision) && (
                  <div className="panel-rapido-acciones">
                    {trabajo.acciones.includes('iniciar') && (
                      <button type="button" className="boton" disabled={ocupado} onClick={() => void ejecutarAccionTrabajo('iniciar', 'Trabajo iniciado.')}>
                        <Icono nombre="produccion" tamano={16} />{ocupado ? 'Iniciando…' : 'Iniciar trabajo ahora'}
                      </button>
                    )}
                    {trabajo.acciones.includes('reanudar') && (
                      <button type="button" className="boton" disabled={ocupado} onClick={() => void ejecutarAccionTrabajo('reanudar', 'Trabajo reanudado.')}>
                        {ocupado ? 'Reanudando…' : 'Reanudar trabajo'}
                      </button>
                    )}
                    {!!trabajo.revision && (
                      <Link to={rutaCompleta} className="boton" onClick={alCerrar}>
                        <Icono nombre="aprobar" tamano={16} />Revisar y decidir
                      </Link>
                    )}
                  </div>
                )}

                {correccion && (
                  <div className="aviso aviso-alerta" style={{ margin: 0 }}>
                    <strong>Observación pendiente ({correccion.aprobador}):</strong> {correccion.comentario || correccion.motivo || 'Sin comentario adicional.'}
                  </div>
                )}

                <div className="panel-rapido-bloque">
                  <h3>Resumen</h3>
                  <dl className="datos" style={{ marginTop: '.45rem', marginBottom: 0 }}>
                    <dt>Prioridad</dt><dd className={trabajo.prioridad === 'urgente' ? 'texto-alerta' : ''}>{PRIORIDADES[trabajo.prioridad]}</dd>
                    <dt>Compromiso</dt><dd><Plazo fecha={trabajo.fecha_compromiso} texto={verFecha(trabajo.fecha_compromiso)} /></dd>
                    <dt>Equipo</dt>
                    <dd>
                      <span className="celda-persona">
                        <Equipo nombres={[trabajo.responsable, ...trabajo.equipo]} />
                        <span>{trabajo.responsable}{trabajo.equipo.length ? ` +${trabajo.equipo.length}` : ''}</span>
                      </span>
                    </dd>
                    {trabajo.descripcion && (<><dt>Detalle</dt><dd>{trabajo.descripcion}</dd></>)}
                  </dl>
                </div>

                {trabajo.comentarios.length > 0 && (
                  <div className="panel-rapido-bloque">
                    <h3 style={{ marginBottom: '.5rem' }}>Últimos comentarios · {trabajo.comentarios.length}</h3>
                    <ul className="comentarios" style={{ marginBottom: 0 }}>
                      {trabajo.comentarios.slice(-3).map(c => (
                        <li key={c.id}>
                          <Avatar nombre={c.autor} chico />
                          <div>
                            <strong>{c.autor}</strong> <span className="tenue" style={{ fontSize: '.78rem' }}>{verFechaHora(c.creado_en)}</span>
                            <p style={{ margin: '.15rem 0 0', fontSize: '.88rem' }}>{c.cuerpo}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        <footer className="panel-rapido-pie">
          <Link to={rutaCompleta} className="boton boton-ancho" onClick={alCerrar}>
            Ir al espacio completo <Icono nombre="flecha" tamano={16} />
          </Link>
        </footer>
      </aside>
    </div>,
    document.body,
  );
}
