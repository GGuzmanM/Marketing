import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, esAborto, mensajeDe, type Catalogos, type OpcionesTrabajo, type TrabajoDetalle as Trabajo } from '../services/api';
import { ESTADOS_TRABAJO, urlSegura, verFecha, verFechaHora } from '../services/formato';
import { Campo, Equipo, Esqueleto, EstadoEtiqueta } from '../components/Campo';
import { CodigoCopiable, GuiaTrabajo } from '../components/GuiaProceso';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';
import { useSesion } from '../services/sesion';
import { PanelEtapa, Decision } from '../components/trabajo/PanelEtapa';
import { PanelRevision } from '../components/trabajo/PanelRevision';
import { DatosTrabajo } from '../components/trabajo/DatosTrabajo';
import { Comentarios } from '../components/trabajo/Comentarios';
import { Prioridad } from './Solicitudes';

const CERRADOS = ['aprobado', 'publicado', 'entregado', 'descartado'];

export function TrabajoDetalle() {
  const { codigo } = useParams();
  const avisar = useAvisos();
  const { refrescarResumen } = useSesion();
  const { confirmar, pedirTexto } = useDialogo();
  const [t, setT] = useState<Trabajo | null>(null);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [opciones, setOpciones] = useState<OpcionesTrabajo | null>(null);
  const [elegida, setElegida] = useState<number | null>(null);
  const [descartando, setDescartando] = useState(false);
  const [ocupadoAccion, setOcupadoAccion] = useState(false);
  const [error, setError] = useState('');
  const borradorSucioRef = useRef(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback((reiniciarEtapa = false) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    api.get<Trabajo>(`/trabajos/${codigo}`, ctrl.signal)
      .then(d => {
        if (ctrl.signal.aborted) return;
        setT(prev => {
          if (reiniciarEtapa || (prev && prev.etapa_actual_id !== d.etapa_actual_id)) {
            setElegida(null);
          }
          return d;
        });
      })
      .catch(e => { if (!esAborto(e)) setError(e.message); });
  }, [codigo]);

  useEffect(() => {
    setT(null);
    setElegida(null);
    setDescartando(false);
    setError('');
    borradorSucioRef.current = false;
    cargar(true);
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);

  useEffect(() => {
    const ctrl = new AbortController();
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(setCatalogos).catch(() => {});
    api.getCacheado<OpcionesTrabajo>('/trabajos/opciones', 120_000, ctrl.signal).then(setOpciones).catch(() => {});
    return () => ctrl.abort();
  }, []);

  const elegirEtapa = async (id: number) => {
    if (id === (elegida ?? t?.etapa_actual_id)) return;
    if (borradorSucioRef.current) {
      const salir = await confirmar({
        titulo: 'Hay cambios sin guardar en el borrador',
        texto: 'Si cambia de etapa ahora, se perderán los cambios que no haya guardado.',
        aceptar: 'Cambiar sin guardar',
        peligro: true,
      });
      if (!salir) return;
      borradorSucioRef.current = false;
    }
    setElegida(id);
  };

  const volver = <Link to="/trabajos" className="volver"><Icono nombre="atras" tamano={16} />Trabajos</Link>;
  if (error) return <div className="pagina">{volver}<p className="aviso aviso-error">{error}</p></div>;
  if (!t) return <div className="pagina">{volver}<div className="tarjeta"><Esqueleto lineas={7} /></div></div>;

  const cerrado = CERRADOS.includes(t.estado);
  const etapa = t.etapas.find(e => e.id === (elegida ?? t.etapa_actual_id)) ?? t.etapas[0] ?? null;
  // La última observación o rechazo explica por qué se está corrigiendo
  const correccion = t.estado === 'por_corregir'
    ? t.etapas.flatMap(e => e.versiones.flatMap(v => v.decisiones)).filter(d => d.decision !== 'aprobado').sort((a, b) => b.id - a.id)[0]
    : null;

  const ejecutar = async (accion: string, cuerpo: object, hecho: string) => {
    if (ocupadoAccion) return;
    setOcupadoAccion(true);
    try {
      await api.post(`/trabajos/${t.codigo}/acciones/${accion}`, cuerpo);
      avisar(hecho);
      void refrescarResumen();
      cargar(true);
    } catch (err) {
      avisar(mensajeDe(err), 'error');
    } finally {
      setOcupadoAccion(false);
    }
  };
  const pausar = async () => {
    const motivo = await pedirTexto({ titulo: 'Poner en pausa', texto: 'El trabajo queda detenido hasta que alguien lo reanude.', aceptar: 'Pausar', campo: { etiqueta: 'Motivo (opcional)' } });
    if (motivo !== null) void ejecutar('pausar', { motivo }, 'Trabajo en pausa.');
  };

  return (
    <div className="pagina entrar">
      {volver}
      <div className="titulo-seccion">
        <div>
          <CodigoCopiable codigo={t.codigo} />
          <h1>{t.titulo}</h1>
        </div>
        <div className="botonera">
          {t.equipo.length > 0 && <Equipo nombres={[t.responsable, ...t.equipo]} max={5} chico={false} />}
          {t.confidencial && <span className="chip chip-gris">Confidencial</span>}
          {t.usa_ia && <span className="chip chip-gris">Usa IA</span>}
          <Prioridad valor={t.prioridad} />
          <EstadoEtiqueta estado={`t-${t.estado}`} texto={ESTADOS_TRABAJO[t.estado] ?? t.estado} />
        </div>
      </div>

      {cerrado && t.ticket_codigo && t.ticket_estado === 'por_validar' && (
        <p className="aviso aviso-alerta">
          El trabajo terminó y la solicitud <Link className="codigo" to={`/solicitudes/${t.ticket_codigo}`}>{t.ticket_codigo}</Link> quedó <strong>Por validar</strong>:
          {' '}falta la conformidad de {t.solicitante_nombre ?? 'quien la pidió'}. Puede darla desde su enlace o registrarla Marketing en la solicitud.
        </p>
      )}
      {cerrado && t.ticket_codigo && t.ticket_estado === 'en_produccion' && (
        <p className="aviso aviso-alerta">
          La solicitud <Link className="codigo" to={`/solicitudes/${t.ticket_codigo}`}>{t.ticket_codigo}</Link> sigue <strong>En producción</strong>
          {t.estado === 'descartado' ? ' y este trabajo se descartó' : ''}. Revísela: puede tener otro trabajo abierto, o toca crear uno nuevo, entregarla o cancelarla.
        </p>
      )}

      <section className="tarjeta pila" style={{ gap: '.85rem' }}>
        <ol className={`pasos pasos-etapas ${t.estado === 'descartado' || t.estado === 'en_pausa' ? 'pasos-detenido' : ''}`} aria-label="Etapas del trabajo">
          {t.etapas.map(e => {
            const hecha = e.estado === 'aprobada';
            const actual = !cerrado && e.id === t.etapa_actual_id && t.estado !== 'pendiente';
            return (
              <li key={e.id} className={`paso ${hecha ? 'paso-hecho' : actual ? 'paso-actual' : ''} ${e.estado === 'omitida' ? 'paso-omitido' : ''} ${etapa && e.id === etapa.id ? 'paso-elegido' : ''}`}
                aria-current={actual ? 'step' : undefined}>
                <button type="button" onClick={() => void elegirEtapa(e.id)} title={`Ver ${e.nombre}`}>{e.nombre}</button>
              </li>
            );
          })}
        </ol>
        <GuiaTrabajo estado={t.estado} etapaActual={t.etapas.find(e => e.id === t.etapa_actual_id)?.nombre} tieneRevision={!!(t.revision?.puedeDecidir || t.revision?.puedeRegistrar)} />
      </section>

      <div className="columnas">
        <div className="pila">
          {t.acciones.length > 0 && (
            <section className="tarjeta panel-acciones">
              <div className="botonera" style={{ justifyContent: 'space-between' }}>
                <h2 style={{ margin: 0 }}>{t.estado === 'pendiente' ? 'Listo para empezar' : 'Acciones'}</h2>
                <div className="botonera">
                  {t.acciones.includes('iniciar') && (
                    <button type="button" className="boton boton-chico" disabled={ocupadoAccion} onClick={() => void ejecutar('iniciar', {}, 'Trabajo iniciado.')}>
                      <Icono nombre="produccion" tamano={16} />{ocupadoAccion ? 'Iniciando…' : 'Iniciar trabajo'}
                    </button>
                  )}
                  {t.acciones.includes('reanudar') && (
                    <button type="button" className="boton boton-chico" disabled={ocupadoAccion} onClick={() => void ejecutar('reanudar', {}, 'Trabajo reanudado.')}>
                      {ocupadoAccion ? 'Reanudando…' : 'Reanudar'}
                    </button>
                  )}
                  {t.acciones.includes('pausar') && (
                    <button type="button" className="boton boton-chico boton-secundario" disabled={ocupadoAccion} onClick={() => void pausar()}>
                      <Icono nombre="pausa" tamano={16} />Pausar
                    </button>
                  )}
                  {t.acciones.includes('descartar') && (
                    <button type="button" className="boton boton-chico boton-secundario" disabled={ocupadoAccion} aria-pressed={descartando} onClick={() => setDescartando(!descartando)}>
                      Descartar
                    </button>
                  )}
                </div>
              </div>
              {descartando && (
                <FormularioDescarte t={t} opciones={opciones} alCerrar={() => setDescartando(false)}
                  alTerminar={() => { setDescartando(false); void refrescarResumen(); cargar(true); }} />
              )}
            </section>
          )}

          {correccion && (
            <section className="tarjeta" style={{ borderColor: 'var(--ambar)' }}>
              <h2><Icono nombre="alerta" />Hay que corregir</h2>
              <Decision d={correccion} puedeDescargar={t.permisos.descargar} />
            </section>
          )}

          {t.revision && (
            <PanelRevision key={t.revision.versionId + '-' + t.revision.nivel.id} t={t} opciones={opciones}
              alCambiar={() => { void refrescarResumen(); cargar(true); }} />
          )}

          {etapa && (
            <PanelEtapa key={etapa.id} t={t} etapa={etapa} opciones={opciones} catalogos={catalogos}
              alCambiarSucio={s => { borradorSucioRef.current = s; }}
              alCambiar={() => { void refrescarResumen(); cargar(false); }} />
          )}

          <Comentarios t={t} alCambiar={() => cargar(false)} />
        </div>

        <div className="pila">
          <DatosTrabajo t={t} opciones={opciones} catalogos={catalogos} alCambiar={() => { void refrescarResumen(); cargar(false); }} />

          {t.publicaciones.length > 0 && (
            <section className="tarjeta">
              <h2>Publicación y entrega</h2>
              <ul className="lista-simple">
                {t.publicaciones.map(p => {
                  const enlaceSeguro = urlSegura(p.enlace);
                  return (
                    <li key={p.id}>
                      <strong>{opciones?.tiposPublicacion[p.tipo] ?? p.tipo}</strong> · {p.canal} · {verFecha(p.publicado_en)}
                      {p.cantidad ? ` · ${p.cantidad} unidades` : ''}{p.sede ? ` · ${p.sede}` : ''}
                      {enlaceSeguro && <div><a href={enlaceSeguro} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={15} />Ver publicación</a></div>}
                      {p.notas && <div className="tenue">{p.notas}</div>}
                      {p.registrado_por && <div className="tenue" style={{ fontSize: '.8rem' }}>Lo registró {p.registrado_por}</div>}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="tarjeta">
            <h2>Historial</h2>
            <ol className="linea-tiempo">
              {t.historial.map((h, i) => (
                <li key={i}>
                  <strong>{ESTADOS_TRABAJO[h.estado_nuevo] ?? h.estado_nuevo}</strong>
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

function FormularioDescarte({ t, opciones, alCerrar, alTerminar }: {
  t: Trabajo; opciones: OpcionesTrabajo | null; alCerrar: () => void; alTerminar: () => void;
}) {
  const avisar = useAvisos();
  const [motivoId, setMotivoId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!motivoId && motivo.trim().length < 3) return setError('Indique por qué se descarta el trabajo (al menos 3 caracteres).');
    setError('');
    setEnviando(true);
    try {
      await api.post(`/trabajos/${t.codigo}/acciones/descartar`, { motivoId, motivo });
      avisar('Trabajo descartado. Lo hecho se conserva.');
      alTerminar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="formulario-accion entrar" onSubmit={enviar}>
      <strong>Descartar el trabajo</strong>
      <p className="tenue" style={{ margin: 0 }}>No se borra nada: queda registrado con su motivo, y las versiones hechas se conservan.</p>
      {error && <p className="aviso aviso-error" role="alert">{error}</p>}
      <div className="fila">
        <Campo etiqueta="Motivo">
          <select value={motivoId} onChange={e => setMotivoId(e.target.value)}>
            <option value="">Otro (escríbalo)</option>
            {opciones?.motivos.filter(m => m.tipo === 'descarte').map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Detalle" obligatorio={!motivoId}>
          <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={1000} />
        </Campo>
      </div>
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>Volver</button>
        <button className="boton boton-peligro" disabled={enviando}>{enviando ? 'Guardando…' : 'Descartar trabajo'}</button>
      </div>
    </form>
  );
}
