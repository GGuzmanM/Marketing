import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, esAborto, mensajeDe, type ArchivoVista, type EtapaTrabajo, type TicketDetalle, type TrabajoDetalle, type VersionEtapa } from '../services/api';
import { useCapaModal } from '../services/capas';
import { CANALES_DECISION, DECISIONES, ESTADOS, ESTADOS_VERSION, urlSegura, verFecha } from '../services/formato';
import { useSesion } from '../services/sesion';
import { claseDe, urlArchivo, urlMiniatura, verTamano } from '../services/subidas';
import { Visor } from './Archivos';
import { Esqueleto, EstadoEtiqueta, Vacio } from './Campo';
import { Icono } from './Icono';

/** Qué se quiere ver: lo enviado en una versión de un trabajo, lo último entregado de un trabajo o el pedido de una solicitud. */
export interface SeleccionEnvio {
  de: 'trabajo' | 'solicitud';
  codigo: string;
  /** Versión a mostrar. Sin ella se muestra lo último entregado del trabajo. */
  versionId?: number | null;
  /** Una línea sobre el ítem elegido, por ejemplo "Publicado · Instagram · 18 dic. 2026". */
  contexto?: string;
  /** Enlace de la publicación, si lo hay. */
  enlace?: string | null;
}

const tieneAlgo = (v: VersionEtapa) => v.archivos.length > 0 || !!v.contenido_texto || !!v.enlace_externo;

/** La versión pedida o, si no se pidió una, la final del trabajo o la última enviada que tenga algo que mostrar. */
function elegirVersion(t: TrabajoDetalle, versionId?: number | null): { etapa: EtapaTrabajo; version: VersionEtapa } | null {
  const todas = t.etapas.flatMap(etapa => etapa.versiones.map(version => ({ etapa, version })));
  if (versionId) return todas.find(x => x.version.id === versionId) ?? null;
  const final = todas.find(x => x.version.id === t.version_final_id);
  if (final && tieneAlgo(final.version)) return final;
  return todas
    .filter(x => x.version.enviada_en && tieneAlgo(x.version))
    .sort((a, b) => (b.version.enviada_en ?? '').localeCompare(a.version.enviada_en ?? ''))[0] ?? null;
}

/**
 * Cajón lateral que muestra solo lo que se envió: la imagen o el video en grande, el guion si es texto
 * y qué respondieron. Para todo lo demás está el botón que abre la ficha completa.
 */
export function VistaEnvio({ seleccion, alCerrar }: { seleccion: SeleccionEnvio | null; alCerrar: () => void }) {
  const { puede } = useSesion();
  const [trabajo, setTrabajo] = useState<TrabajoDetalle | null>(null);
  const [ticket, setTicket] = useState<TicketDetalle | null>(null);
  const [error, setError] = useState('');
  const panelRef = useRef<HTMLElement>(null);
  const de = seleccion?.de;
  const codigo = seleccion?.codigo;

  useEffect(() => {
    setTrabajo(null);
    setTicket(null);
    setError('');
    if (!de || !codigo) return;
    const ctrl = new AbortController();
    const pedido = de === 'trabajo'
      ? api.get<TrabajoDetalle>(`/trabajos/${codigo}`, ctrl.signal).then(setTrabajo)
      : api.get<TicketDetalle>(`/tickets/${codigo}`, ctrl.signal).then(setTicket);
    pedido.catch(e => { if (!esAborto(e)) setError(mensajeDe(e)); });
    return () => ctrl.abort();
  }, [de, codigo]);

  useCapaModal(!!seleccion, panelRef, alCerrar);

  const elegida = useMemo(() => (trabajo ? elegirVersion(trabajo, seleccion?.versionId) : null), [trabajo, seleccion?.versionId]);

  if (!seleccion) return null;

  const puedeDescargar = puede('archivo.descargar_original');
  const ruta = seleccion.de === 'trabajo' ? `/trabajos/${seleccion.codigo}` : `/solicitudes/${seleccion.codigo}`;
  const enlacePublicacion = urlSegura(seleccion.enlace);
  const v = elegida?.version;
  const enlaceVersion = urlSegura(v?.enlace_externo);

  return createPortal(
    <div className="velo velo-panel" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <aside ref={panelRef} tabIndex={-1} className="panel-rapido" role="dialog" aria-modal="true" aria-label={`Lo enviado en ${seleccion.codigo}`}>
        <header className="panel-rapido-cabecera">
          <div className="botonera" style={{ gap: '.45rem' }}>
            <span className="codigo">{seleccion.codigo}</span>
            {v && <EstadoEtiqueta estado={`v-${v.estado}`} texto={ESTADOS_VERSION[v.estado] ?? v.estado} />}
            {ticket && <EstadoEtiqueta estado={ticket.estado} texto={ESTADOS[ticket.estado] ?? ticket.estado} />}
          </div>
          <div className="botonera" style={{ gap: '.35rem' }}>
            <Link to={ruta} className="boton boton-chico boton-secundario" onClick={alCerrar}>
              {seleccion.de === 'trabajo' ? 'Abrir el trabajo' : 'Abrir la solicitud'} <Icono nombre="flecha" tamano={14} />
            </Link>
            <button type="button" className="boton-icono" onClick={alCerrar} aria-label="Cerrar" title="Cerrar (Esc)">
              <Icono nombre="x" />
            </button>
          </div>
        </header>

        <div className="panel-rapido-cuerpo">
          {error && <p className="aviso aviso-error">{error}</p>}
          {!error && !trabajo && !ticket && <Esqueleto lineas={6} />}

          {trabajo && (
            <>
              <div>
                <h2 className="panel-rapido-titulo">{trabajo.titulo}</h2>
                <p className="tenue" style={{ margin: '.2rem 0 0', fontSize: '.86rem' }}>
                  {elegida
                    ? [`${elegida.etapa.nombre} · versión ${elegida.version.numero}`, elegida.version.autor && `la envió ${elegida.version.autor}`, elegida.version.enviada_en && verFecha(elegida.version.enviada_en)].filter(Boolean).join(' · ')
                    : trabajo.plantilla}
                </p>
                {seleccion.contexto && <p className="envio-contexto">{seleccion.contexto}</p>}
              </div>

              {!elegida && (
                <Vacio titulo="Todavía no hay nada entregado" icono={<Icono nombre="archivo" tamano={32} />}>
                  Cuando se envíe un archivo o un guion en este trabajo, se verá aquí.
                </Vacio>
              )}

              {v && v.archivos.length > 0 && <Galeria key={v.id} archivos={v.archivos} puedeDescargar={puedeDescargar} />}
              {v?.contenido_texto && <pre className="guion-lectura">{v.contenido_texto}</pre>}
              {v && !tieneAlgo(v) && !enlacePublicacion && (
                <p className="tenue" style={{ margin: 0 }}>Este paso se registró sin archivo ni texto.</p>
              )}

              {(enlaceVersion || enlacePublicacion) && (
                <div className="envio-enlaces">
                  {enlacePublicacion && <a href={enlacePublicacion} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={15} />Ver la publicación</a>}
                  {enlaceVersion && <a href={enlaceVersion} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={15} />Abrir el material</a>}
                </div>
              )}
              {v?.notas && <p className="tenue" style={{ margin: 0 }}><strong>Nota:</strong> {v.notas}</p>}

              {v && v.decisiones.length > 0 && (
                <div className="panel-rapido-bloque">
                  <h3 style={{ marginBottom: '.6rem' }}>Qué le respondieron</h3>
                  <ul className="envio-respuestas">
                    {v.decisiones.map(d => (
                      <li key={d.id}>
                        <div className="envio-respuesta-cabecera">
                          <EstadoEtiqueta estado={d.decision === 'aprobado' ? 'v-aprobada' : 'v-observada'} texto={DECISIONES[d.decision] ?? d.decision} />
                          <strong>{d.aprobador}</strong>
                          <span className="tenue">{verFecha(d.decidido_en)}{d.registrado_por_tercero && CANALES_DECISION[d.canal] ? ` · ${CANALES_DECISION[d.canal]}` : ''}</span>
                        </div>
                        {(d.motivo || d.comentario) && <p className="texto-largo">{[d.motivo, d.comentario].filter(Boolean).join(': ')}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {ticket && (
            <>
              <div>
                <h2 className="panel-rapido-titulo">{ticket.titulo}</h2>
                <p className="tenue" style={{ margin: '.2rem 0 0', fontSize: '.86rem' }}>
                  Lo pidió {ticket.solicitante_nombre} · {ticket.area} · {verFecha(ticket.creado_en)}
                </p>
                {seleccion.contexto && <p className="envio-contexto">{seleccion.contexto}</p>}
              </div>
              {ticket.archivos.length > 0 && <Galeria key={ticket.id} archivos={ticket.archivos} puedeDescargar={puedeDescargar} />}
              <p className="texto-largo" style={{ margin: 0 }}>{ticket.descripcion}</p>
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

/** Un archivo en grande y, si hay más, una tira de miniaturas para pasar de uno a otro. */
function Galeria({ archivos, puedeDescargar }: { archivos: ArchivoVista[]; puedeDescargar: boolean }) {
  const [indice, setIndice] = useState(0);
  const [ampliado, setAmpliado] = useState(false);
  const a = archivos[Math.min(indice, archivos.length - 1)];
  const clase = claseDe(a.extension);

  return (
    <div>
      {clase === 'imagen' ? (
        <button type="button" className="envio-portada" onClick={() => setAmpliado(true)} title="Ver en grande" aria-label={`Ver en grande ${a.nombre}`}>
          <img src={urlArchivo(a.uuid)} alt={a.nombre} />
        </button>
      ) : clase === 'video' ? (
        <div className="envio-portada"><video key={a.uuid} src={urlArchivo(a.uuid)} controls playsInline preload="metadata" /></div>
      ) : clase === 'audio' ? (
        <div className="envio-ficha"><Icono nombre="archivo" tamano={30} /><audio key={a.uuid} src={urlArchivo(a.uuid)} controls style={{ width: '100%' }} /></div>
      ) : (
        <div className="envio-ficha">
          {a.tiene_miniatura
            ? <img src={urlMiniatura(a.uuid)} alt="" />
            : <><Icono nombre="archivo" tamano={30} /><strong>{a.extension.toUpperCase() || 'ARCHIVO'}</strong></>}
          {clase === 'pdf' || clase === 'texto'
            ? <a className="boton boton-chico boton-secundario" href={urlArchivo(a.uuid)} target="_blank" rel="noopener noreferrer"><Icono nombre="externo" tamano={15} />Abrir</a>
            : puedeDescargar
              ? <a className="boton boton-chico boton-secundario" href={urlArchivo(a.uuid, true)} download={a.nombre}><Icono nombre="descargar" tamano={15} />Descargar</a>
              : <span>Este tipo de archivo no se puede ver aquí.</span>}
        </div>
      )}

      <div className="envio-pie">
        <span className="archivo-nombre" title={a.nombre}>{a.nombre}</span>
        <span>{archivos.length > 1 ? `${Math.min(indice, archivos.length - 1) + 1} de ${archivos.length} · ` : ''}{verTamano(a.tamano_bytes)}</span>
      </div>

      {archivos.length > 1 && (
        <div className="envio-tiras" role="group" aria-label="Archivos enviados">
          {archivos.map((x, i) => (
            <button key={x.uuid} type="button" className={`envio-tira ${x.uuid === a.uuid ? 'activa' : ''}`} aria-pressed={x.uuid === a.uuid}
              onClick={() => { setIndice(i); setAmpliado(false); }} title={x.nombre} aria-label={`Ver ${x.nombre}`}>
              {x.tiene_miniatura ? <img src={urlMiniatura(x.uuid)} alt="" loading="lazy" /> : (x.extension.toUpperCase() || '?')}
            </button>
          ))}
        </div>
      )}

      {ampliado && clase === 'imagen' && (
        <Visor archivo={a} puedeDescargar={puedeDescargar} alCerrar={() => setAmpliado(false)} />
      )}
    </div>
  );
}
