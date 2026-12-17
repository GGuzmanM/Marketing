import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, esAborto, mensajeDe, type PendienteDecision } from '../services/api';
import { urlSegura, verFecha, verFechaHora } from '../services/formato';
import { Esqueleto, Vacio } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Cabecera } from '../components/Cabecera';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';
import { ListaArchivos } from '../components/Archivos';
import { useSesion } from '../services/sesion';
import { Prioridad } from './Solicitudes';

/** Lo que espera una decisión. Pensada para revisar y aprobar desde el celular. */
export function Aprobaciones() {
  const avisar = useAvisos();
  const { refrescarResumen } = useSesion();
  const { confirmar, pedirTexto } = useDialogo();
  const [pendientes, setPendientes] = useState<PendienteDecision[] | null>(null);
  const [error, setError] = useState('');
  const [ocupados, setOcupados] = useState<Set<number>>(() => new Set());
  const [busqueda, setBusqueda] = useState('');
  const [soloUrgentes, setSoloUrgentes] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    api.get<{ pendientes: PendienteDecision[] }>('/trabajos/pendientes', ctrl.signal)
      .then(r => { if (!ctrl.signal.aborted) setPendientes(r.pendientes); })
      .catch(e => { if (!esAborto(e)) setError(e.message); });
  }, []);
  useEffect(() => {
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);

  const decidir = async (p: PendienteDecision, decision: 'aprobado' | 'observado') => {
    if (ocupados.has(p.version_id)) return;
    let comentario: string | null = '';
    if (decision === 'aprobado') {
      const si = await confirmar({ titulo: `Aprobar ${p.etapa.toLowerCase()} v${p.numero}`, texto: `${p.titulo}. Quedará registrado a su nombre.`, aceptar: 'Aprobar' });
      if (!si) return;
    } else {
      comentario = await pedirTexto({ titulo: 'Observar', texto: `${p.titulo}. El equipo corregirá y volverá a enviar.`, aceptar: 'Enviar observación', campo: { etiqueta: 'Qué hay que corregir', obligatorio: true } });
      if (comentario === null) return;
    }
    setOcupados(prev => new Set(prev).add(p.version_id));
    try {
      const r = await api.post<{ siguienteNivel?: string }>(`/trabajos/${p.codigo}/versiones/${p.version_id}/decision`, { decision, comentario, nivel: p.nivel_pendiente });
      avisar(decision === 'aprobado' ? (r.siguienteNivel ? `Aprobado. Pasa a ${r.siguienteNivel}.` : 'Aprobado.') : 'Observación enviada al equipo.');
      void refrescarResumen();
      cargar();
    } catch (err) {
      avisar(mensajeDe(err), 'error');
      void refrescarResumen();
      cargar();
    } finally {
      setOcupados(prev => { const next = new Set(prev); next.delete(p.version_id); return next; });
    }
  };

  const filtradas = useMemo(() => {
    if (!pendientes) return [];
    const q = busqueda.trim().toLowerCase();
    return pendientes.filter(p => {
      if (soloUrgentes && p.prioridad !== 'urgente' && p.prioridad !== 'alta') return false;
      if (!q) return true;
      return `${p.codigo} ${p.titulo} ${p.etapa} ${p.area} ${p.autor ?? ''}`.toLowerCase().includes(q);
    });
  }, [pendientes, busqueda, soloUrgentes]);

  const propias = filtradas.filter(p => p.modo === 'decidir');
  const ajenas = filtradas.filter(p => p.modo === 'registrar');
  const urgentesTotal = pendientes?.filter(p => p.prioridad === 'urgente' || p.prioridad === 'alta').length ?? 0;

  return (
    <div className="pagina">
      <Cabecera icono="aprobar" titulo="Por aprobar" tono="ambar">Guiones y piezas que esperan una decisión rápida.</Cabecera>

      {pendientes && pendientes.length > 1 && (
        <div className="barra-filtros">
          <div className="herramientas">
            <div className="filtros-rapidos" style={{ paddingTop: 0, borderTop: 0 }}>
              <button type="button" className={`filtro-chip tono-azul ${!soloUrgentes ? 'activa' : ''}`} onClick={() => setSoloUrgentes(false)}>
                Todas <span className="cuenta">{pendientes.length}</span>
              </button>
              {urgentesTotal > 0 && (
                <button type="button" className={`filtro-chip tono-rojo ${soloUrgentes ? 'activa' : ''}`} onClick={() => setSoloUrgentes(u => !u)}>
                  Prioritarias <span className="cuenta">{urgentesTotal}</span>
                </button>
              )}
            </div>
            <div className="entrada-icono">
              <Icono nombre="buscar" tamano={16} />
              <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Filtrar por título, código o área…" />
            </div>
          </div>
        </div>
      )}

      {error && <p className="aviso aviso-error">{error}</p>}
      {pendientes === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}

      {pendientes && pendientes.length === 0 && (
        <section className="tarjeta">
          <Vacio alDia personaje="pia" titulo="Nada espera su decisión" icono={<Icono nombre="aprobar" tamano={40} />}>
            Cuando el equipo envíe un guion o una pieza a revisión, aparecerá aquí.
          </Vacio>
        </section>
      )}

      {pendientes && pendientes.length > 0 && filtradas.length === 0 && (
        <section className="tarjeta">
          <Vacio titulo="Sin coincidencias con el filtro" icono={<Icono nombre="buscar" tamano={36} />}>
            Pruebe borrando el texto o quitando el filtro de prioritarias.
          </Vacio>
        </section>
      )}

      {propias.length > 0 && (
        <>
          <h2 style={{ margin: 0 }}>Esperan su decisión <span className="tenue">· {propias.length}</span></h2>
          <div className="pendientes entrar">
            {propias.map(p => (
              <Tarjeta key={p.version_id} p={p}>
                <button type="button" className="boton" disabled={ocupados.has(p.version_id)} onClick={() => decidir(p, 'aprobado')}><Icono nombre="check" />Aprobar</button>
                <button type="button" className="boton boton-secundario" disabled={ocupados.has(p.version_id)} onClick={() => decidir(p, 'observado')}>Observar</button>
                <Link className="boton boton-secundario" to={`/trabajos/${p.codigo}`}>Ver todo</Link>
              </Tarjeta>
            ))}
          </div>
        </>
      )}

      {ajenas.length > 0 && (
        <>
          <div>
            <h2 style={{ margin: 0 }}>Esperan a otra persona <span className="tenue">· {ajenas.length}</span></h2>
            <p className="tenue" style={{ margin: 0 }}>Si ya respondió por WhatsApp o de palabra, puede registrar su decisión.</p>
          </div>
          <div className="pendientes entrar">
            {ajenas.map(p => (
              <Tarjeta key={p.version_id} p={p}>
                <Link className="boton boton-secundario" to={`/trabajos/${p.codigo}`}>Registrar su decisión</Link>
              </Tarjeta>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Tarjeta({ p, children }: { p: PendienteDecision; children: ReactNode }) {
  const puedeDescargar = useSesion().puede('archivo.descargar_original');
  const [completo, setCompleto] = useState(false);
  const largo = (p.extracto?.length ?? 0) >= 400;
  return (
    <article className={`tarjeta pendiente ${p.prioridad === 'urgente' ? 'ficha-urgente' : p.prioridad === 'alta' ? 'ficha-alta' : ''}`}>
      <div className="ficha-cabecera">
        <Link className="codigo" to={`/trabajos/${p.codigo}`}>{p.codigo}</Link>
        <span className="botonera" style={{ gap: '.3rem' }}>
          {p.confidencial && <span className="chip chip-gris">Confidencial</span>}
          <Prioridad valor={p.prioridad} />
          <span className="chip">{p.nivel_nombre}</span>
        </span>
      </div>
      <h3>{p.titulo}</h3>
      <p className="tenue" style={{ margin: 0, fontSize: '.86rem' }}>
        {p.etapa} · versión {p.numero} · {p.area}
        {p.autor ? ` · enviado por ${p.autor}` : ''}{p.enviada_en ? ` · ${verFechaHora(p.enviada_en)}` : ''}
        {p.fecha_compromiso ? ` · compromiso ${verFecha(p.fecha_compromiso)}` : ''}
      </p>
      {p.modo === 'decidir' && p.porDelegacionDe && <p className="aviso" style={{ margin: 0 }}>Por delegación de {p.porDelegacionDe}</p>}
      {p.extracto && (
        <div>
          <pre className={`guion-lectura ${completo ? '' : 'guion-corto'}`}>{p.extracto}{largo ? '…' : ''}</pre>
          {(p.extracto.length > 180 || largo) && (
            largo && completo
              ? <Link to={`/trabajos/${p.codigo}`}>Leer el guion completo</Link>
              : <button type="button" className="boton-texto" onClick={() => setCompleto(!completo)}>{completo ? 'Ver menos' : 'Ver más'}</button>
          )}
        </div>
      )}
      <ListaArchivos archivos={p.archivos} puedeDescargar={puedeDescargar} />
      {urlSegura(p.enlace_externo) && (
        <a href={urlSegura(p.enlace_externo)!} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={16} />Abrir el material</a>
      )}
      {p.notas && <p className="tenue" style={{ margin: 0 }}><strong>Nota del equipo:</strong> {p.notas}</p>}
      <div className="pendiente-botones">{children}</div>
    </article>
  );
}
