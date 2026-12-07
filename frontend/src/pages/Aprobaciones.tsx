import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, mensajeDe, type PendienteDecision } from '../services/api';
import { verFecha, verFechaHora } from '../services/formato';
import { Esqueleto, Vacio } from '../components/Campo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';
import { ListaArchivos } from '../components/Archivos';
import { useSesion } from '../services/sesion';
import { Prioridad } from './Solicitudes';

/** Lo que espera una decisión. Pensada para revisar y aprobar desde el celular. */
export function Aprobaciones() {
  const avisar = useAvisos();
  const { confirmar, pedirTexto } = useDialogo();
  const [pendientes, setPendientes] = useState<PendienteDecision[] | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState<number | null>(null);

  const cargar = useCallback(() => {
    api.get<{ pendientes: PendienteDecision[] }>('/trabajos/pendientes').then(r => setPendientes(r.pendientes)).catch(e => setError(e.message));
  }, []);
  useEffect(cargar, [cargar]);

  const decidir = async (p: PendienteDecision, decision: 'aprobado' | 'observado') => {
    let comentario: string | null = '';
    if (decision === 'aprobado') {
      const si = await confirmar({ titulo: `Aprobar ${p.etapa.toLowerCase()} v${p.numero}`, texto: `${p.titulo}. Quedará registrado a su nombre.`, aceptar: 'Aprobar' });
      if (!si) return;
    } else {
      comentario = await pedirTexto({ titulo: 'Observar', texto: `${p.titulo}. El equipo corregirá y volverá a enviar.`, aceptar: 'Enviar observación', campo: { etiqueta: 'Qué hay que corregir', obligatorio: true } });
      if (comentario === null) return;
    }
    setOcupado(p.version_id);
    try {
      const r = await api.post<{ siguienteNivel?: string }>(`/trabajos/${p.codigo}/versiones/${p.version_id}/decision`, { decision, comentario });
      avisar(decision === 'aprobado' ? (r.siguienteNivel ? `Aprobado. Pasa a ${r.siguienteNivel}.` : 'Aprobado.') : 'Observación enviada al equipo.');
      cargar();
    } catch (err) {
      avisar(mensajeDe(err), 'error');
      cargar();
    } finally {
      setOcupado(null);
    }
  };

  const propias = pendientes?.filter(p => p.modo === 'decidir') ?? [];
  const ajenas = pendientes?.filter(p => p.modo === 'registrar') ?? [];

  return (
    <div className="pagina">
      <div className="titulo-seccion">
        <div>
          <h1>Por aprobar</h1>
          <p className="tenue" style={{ margin: 0 }}>Guiones y piezas que esperan una decisión.</p>
        </div>
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}
      {pendientes === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}

      {pendientes && pendientes.length === 0 && (
        <section className="tarjeta">
          <Vacio alDia personaje="pia" titulo="Nada espera su decisión" icono={<Icono nombre="aprobar" tamano={40} />}>
            Cuando el equipo envíe un guion o una pieza a revisión, aparecerá aquí.
          </Vacio>
        </section>
      )}

      {propias.length > 0 && (
        <>
          <h2 style={{ margin: 0 }}>Esperan su decisión <span className="tenue">· {propias.length}</span></h2>
          <div className="pendientes entrar">
            {propias.map(p => (
              <Tarjeta key={p.version_id} p={p}>
                <button className="boton" disabled={ocupado === p.version_id} onClick={() => decidir(p, 'aprobado')}><Icono nombre="check" />Aprobar</button>
                <button className="boton boton-secundario" disabled={ocupado === p.version_id} onClick={() => decidir(p, 'observado')}>Observar</button>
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
      {p.enlace_externo && (
        <a href={p.enlace_externo} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={16} />Abrir el material</a>
      )}
      {p.notas && <p className="tenue" style={{ margin: 0 }}><strong>Nota del equipo:</strong> {p.notas}</p>}
      <div className="pendiente-botones">{children}</div>
    </article>
  );
}
