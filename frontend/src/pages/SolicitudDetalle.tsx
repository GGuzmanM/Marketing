import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, esAborto, type Catalogos, type TicketDetalle, type TrabajoResumen } from '../services/api';
import { useSesion } from '../services/sesion';
import { AccionesTicket } from '../components/AccionesTicket';
import { ESTADOS, ESTADOS_TRABAJO, PRIORIDADES, verFecha, verFechaHora } from '../services/formato';
import { Avatar, Esqueleto, EstadoEtiqueta } from '../components/Campo';
import { CodigoCopiable, GuiaTicket } from '../components/GuiaProceso';
import { Icono } from '../components/Icono';
import { Pasos } from '../components/Pasos';
import { ListaArchivos, ZonaArchivos } from '../components/Archivos';
import { Prioridad } from './Solicitudes';

const RESULTADOS: Record<string, string> = {
  conforme: 'Conforme', con_observaciones: 'Conforme con observaciones', no_conforme: 'No conforme', sin_respuesta: 'Sin respuesta',
};

const ORIGENES: Record<string, string> = {
  formulario: 'Formulario', verbal: 'Pedido verbal', interno_marketing: 'Interno de Marketing',
};

const MOTIVOS_ESTADO: Record<string, string> = {
  rechazado: 'Motivo del rechazo:',
  cancelado: 'Motivo de la cancelación:',
  requiere_info: 'Se pidió al solicitante:',
};

export function SolicitudDetalle() {
  const { codigo } = useParams();
  const [t, setT] = useState<TicketDetalle | null>(null);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [error, setError] = useState('');
  const { puede, usuario } = useSesion();
  const veTrabajos = puede('trabajo.ver');
  const [trabajos, setTrabajos] = useState<TrabajoResumen[]>([]);
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    api.get<TicketDetalle>(`/tickets/${codigo}`, ctrl.signal)
      .then(d => { if (!ctrl.signal.aborted) setT(d); })
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    if (veTrabajos) {
      api.get<{ trabajos: TrabajoResumen[] }>(`/trabajos?ticket=${codigo}`, ctrl.signal)
        .then(r => { if (!ctrl.signal.aborted) setTrabajos(r.trabajos); })
        .catch(e => { if (!esAborto(e)) setTrabajos([]); });
    }
  }, [codigo, veTrabajos]);

  useEffect(() => {
    setT(null);
    setTrabajos([]);
    setError('');
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);
  useEffect(() => {
    const ctrl = new AbortController();
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(setCatalogos).catch(() => {});
    return () => ctrl.abort();
  }, []);

  const volver = <Link to="/solicitudes" className="volver"><Icono nombre="atras" tamano={16} />Solicitudes</Link>;
  if (error) return <div className="pagina">{volver}<p className="aviso aviso-error">{error}</p></div>;
  if (!t) return <div className="pagina">{volver}<div className="tarjeta"><Esqueleto lineas={6} /></div></div>;

  // El motivo del estado actual, a la vista (también queda en el historial)
  const motivoEstado = t.estado in MOTIVOS_ESTADO
    ? [...t.historial].reverse().find(h => h.estado_nuevo === t.estado)?.motivo ?? null
    : null;

  return (
    <div className="pagina entrar">
      {volver}
      <div className="titulo-seccion">
        <div>
          <CodigoCopiable codigo={t.codigo} />
          <h1>{t.titulo}</h1>
        </div>
        <div className="botonera">
          {t.confidencial && <span className="chip chip-gris">Confidencial</span>}
          <Prioridad valor={t.prioridad} />
          <EstadoEtiqueta estado={t.estado} texto={ESTADOS[t.estado] ?? t.estado} />
        </div>
      </div>

      <section className="tarjeta pila" style={{ gap: '.85rem' }}>
        <Pasos estado={t.estado} />
        <GuiaTicket estado={t.estado} />
      </section>

      <div className="columnas">
        <div className="pila">
          <AccionesTicket t={t} catalogos={catalogos} alCambiar={() => cargar()} />
          {motivoEstado && (
            <p className={`aviso ${t.estado === 'requiere_info' ? 'aviso-alerta' : 'aviso-error'}`} style={{ margin: 0 }}>
              <strong>{MOTIVOS_ESTADO[t.estado]}</strong> {motivoEstado}
            </p>
          )}

          {veTrabajos && (trabajos.length > 0 || (puede('trabajo.crear') && ['aprobado', 'en_produccion'].includes(t.estado))) && (
            <section className="tarjeta">
              <div className="titulo-seccion" style={{ marginBottom: '.5rem' }}>
                <h2 style={{ margin: 0 }}>Trabajos de esta solicitud{trabajos.length > 0 && <span className="tenue"> · {trabajos.length}</span>}</h2>
                {puede('trabajo.crear') && ['aprobado', 'en_produccion'].includes(t.estado) && (
                  <Link to={`/trabajos/nuevo?ticket=${t.codigo}`} className="boton boton-chico"><Icono nombre="mas" tamano={16} />Crear trabajo</Link>
                )}
              </div>
              {trabajos.length === 0 ? (
                <p className="tenue" style={{ margin: 0 }}>Aún no se ha abierto ningún trabajo. Cree uno por cada pieza que haya que producir.</p>
              ) : (
                <ul className="lista">
                  {trabajos.map(tr => (
                    <li key={tr.id}>
                      <Link to={`/trabajos/${tr.codigo}`} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                        <span style={{ minWidth: 0 }}>
                          <span className="lista-titulo" style={{ display: 'block', fontWeight: 600 }}>{tr.titulo}</span>
                          <span className="tenue" style={{ fontSize: '.82rem' }}>{tr.codigo} · {tr.responsable}{tr.etapa_actual ? ` · ${tr.etapa_actual} (${tr.etapa_orden}/${tr.etapas_total})` : ''}</span>
                        </span>
                        <EstadoEtiqueta estado={`t-${tr.estado}`} texto={ESTADOS_TRABAJO[tr.estado] ?? tr.estado} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="tarjeta">
            <h2>Pedido</h2>
            <p className="texto-largo">{t.descripcion}</p>
            <dl className="datos">
              <dt>Tipo de pieza</dt><dd>{t.tipo_pieza ?? 'Sin definir'}</dd>
              <dt>Prioridad</dt><dd className={t.prioridad === 'urgente' ? 'texto-alerta' : ''}>{PRIORIDADES[t.prioridad]}</dd>
              {t.motivo_urgencia && (<><dt>Motivo de urgencia</dt><dd>{t.motivo_urgencia}</dd></>)}
              <dt>Para cuándo</dt><dd>{verFecha(t.fecha_deseada)}</dd>
              {t.plazo_acordado && (<><dt>Plazo acordado</dt><dd>{verFecha(t.plazo_acordado)}</dd></>)}
              <dt>Lo atiende</dt>
              <dd>
                {t.area_destino ?? 'Por definir'}
                {t.asignado && <span className="celda-persona" style={{ marginTop: '.3rem' }}><Avatar nombre={t.asignado} chico />{t.asignado}</span>}
              </dd>
              {t.resultado_cierre && (<><dt>Resultado</dt><dd>{RESULTADOS[t.resultado_cierre]}</dd></>)}
              {t.duplicado_de && (<><dt>Duplicada de</dt><dd><Link className="codigo" to={`/solicitudes/${t.duplicado_de}`}>{t.duplicado_de}</Link></dd></>)}
              {t.cerrado_en && (<><dt>Cerrada</dt><dd>{verFechaHora(t.cerrado_en)}</dd></>)}
            </dl>
          </section>

          {(t.puedeAdjuntar || t.archivos.length > 0) && (
            <section className="tarjeta">
              <h2>Adjuntos{t.archivos.length > 0 && <span className="tenue"> · {t.archivos.length}</span>}</h2>
              {t.puedeAdjuntar ? (
                <ZonaArchivos destino={{ tipo: 'ticket', ticket: t.codigo }} archivos={t.archivos} alCambiar={() => cargar()}
                  puedeDescargar={puede('archivo.descargar_original')}
                  puedeQuitar={a => puede('archivo.eliminar') || a.subido_por_usuario_id === usuario?.id}
                  ayuda="Referencias, logos, textos o fotos que mandó el área. Se guardan en la NAS, en la carpeta de la solicitud." />
              ) : <ListaArchivos archivos={t.archivos} puedeDescargar={puede('archivo.descargar_original')} />}
            </section>
          )}
        </div>

        <div className="pila">
          <section className="tarjeta">
            <h2>Solicitante</h2>
            <div className="celda-persona" style={{ marginBottom: '.9rem' }}>
              <Avatar nombre={t.solicitante_nombre} />
              <div>
                <strong>{t.solicitante_nombre}</strong>
                <div className="tenue" style={{ fontSize: '.86rem' }}>{t.area}{t.sede ? ` · ${t.sede}` : ''}</div>
              </div>
            </div>
            <dl className="datos">
              {t.solicitante_contacto && (<><dt>Contacto</dt><dd>{t.solicitante_contacto}</dd></>)}
              <dt>Origen</dt><dd>{ORIGENES[t.origen] ?? t.origen}</dd>
              <dt>Recibida</dt><dd>{verFechaHora(t.creado_en)}</dd>
            </dl>
          </section>

          <section className="tarjeta">
            <h2>Historial</h2>
            <ol className="linea-tiempo">
              {t.historial.map((h, i) => (
                <li key={i}>
                  <strong>{ESTADOS[h.estado_nuevo] ?? h.estado_nuevo}</strong>
                  <div className="tenue" style={{ fontSize: '.82rem' }}>{verFechaHora(h.ocurrido_en)}{h.usuario ? ` · ${h.usuario}` : ''}</div>
                  {h.motivo && <p>{h.motivo}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
