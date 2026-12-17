import { useEffect, useRef, useState } from 'react';
import { api, mensajeDe, type Catalogos, type DecisionVersion, type EtapaTrabajo, type OpcionesTrabajo, type TrabajoDetalle, type VersionEtapa } from '../../services/api';
import { hayCapaAbierta } from '../../services/capas';
import { CANALES_DECISION, DECISIONES, ESTADOS_ETAPA, ESTADOS_VERSION, hoyISO, urlSegura, verFechaHora } from '../../services/formato';
import { Avatar, Campo, EstadoEtiqueta } from '../Campo';
import { Icono } from '../Icono';
import { useAvisos } from '../Avisos';
import { useDialogo } from '../Dialogo';
import { ListaArchivos, ZonaArchivos } from '../Archivos';
import { useSesion } from '../../services/sesion';

const TIPO_ETAPA: Record<string, string> = {
  produccion: 'Se produce un entregable', registro: 'Solo se registra que se hizo', publicacion: 'Se registra dónde y cuándo salió',
};

/** Una etapa del trabajo: lo que se está haciendo ahora (editable) y todas sus versiones anteriores. */
export function PanelEtapa({ t, etapa, opciones, catalogos, alCambiar, alCambiarSucio }: {
  t: TrabajoDetalle; etapa: EtapaTrabajo; opciones: OpcionesTrabajo | null; catalogos: Catalogos | null;
  alCambiar: () => void; alCambiarSucio?: (sucio: boolean) => void;
}) {
  const avisar = useAvisos();
  const { pedirTexto } = useDialogo();
  const [reasignando, setReasignando] = useState(false);
  const esActual = etapa.id === t.etapa_actual_id;
  const ultima = etapa.versiones.at(-1) ?? null;
  const editable = esActual && t.permisos.editar && ultima?.estado === 'borrador' && ['en_curso', 'por_corregir'].includes(t.estado);
  const abierta = !['aprobada', 'omitida', 'descartada'].includes(etapa.estado);

  const reasignar = async (personaId: string) => {
    if (!personaId || reasignando) return;
    setReasignando(true);
    try {
      await api.put(`/trabajos/${t.codigo}/etapas/${etapa.id}`, { responsablePersonaId: personaId });
      avisar('Responsable de la etapa actualizado.');
      alCambiar();
    } catch (err) {
      avisar((err as Error).message, 'error');
    } finally {
      setReasignando(false);
    }
  };

  const omitir = async () => {
    const motivo = await pedirTexto({ titulo: `Omitir "${etapa.nombre}"`, texto: 'La etapa es opcional. El trabajo pasará a la siguiente.', aceptar: 'Omitir etapa', campo: { etiqueta: 'Motivo (opcional)' } });
    if (motivo === null) return;
    try {
      await api.post(`/trabajos/${t.codigo}/etapas/${etapa.id}/omitir`, { motivo });
      avisar('Etapa omitida.');
      alCambiar();
    } catch (err) {
      avisar((err as Error).message, 'error');
    }
  };

  const anteriores = etapa.versiones.filter(v => !(editable && v.id === ultima?.id)).slice().reverse();

  return (
    <section className="tarjeta">
      <div className="titulo-seccion" style={{ marginBottom: '.6rem' }}>
        <div>
          <h2 style={{ margin: 0 }}>{etapa.orden}. {etapa.nombre}</h2>
          <span className="tenue" style={{ fontSize: '.84rem' }}>
            {TIPO_ETAPA[etapa.tipo]}{etapa.opcional ? ' · opcional' : ''}{etapa.ciclos > 0 ? ` · ${etapa.ciclos} ${etapa.ciclos === 1 ? 'vuelta' : 'vueltas'} de corrección` : ''}
          </span>
        </div>
        <EstadoEtiqueta estado={`e-${etapa.estado}`} texto={ESTADOS_ETAPA[etapa.estado] ?? etapa.estado} />
      </div>

      <div className="etapa-datos">
        <span className="celda-persona">
          <span className="tenue">Responsable:</span>
          {etapa.responsable ? <><Avatar nombre={etapa.responsable} chico />{etapa.responsable}</> : <span className="tenue">Sin asignar</span>}
        </span>
        {t.permisos.dirigir && abierta && (
          <select aria-label="Cambiar responsable de la etapa" value="" disabled={reasignando} onChange={e => reasignar(e.target.value)} style={{ width: 'auto' }}>
            <option value="">{reasignando ? 'Cambiando…' : 'Cambiar…'}</option>
            {catalogos?.responsables?.filter(p => p.id !== etapa.responsable_persona_id).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
        <span className="tenue">
          {etapa.niveles.length
            ? `Aprueba: ${etapa.niveles.map(n => n.nombre).join(' → ')}`
            : etapa.tipo === 'publicacion' ? 'Cierra el trabajo' : 'No requiere aprobación: al terminarla, el trabajo avanza solo'}
        </span>
      </div>

      {etapa.estado === 'pendiente' && (
        <p className="tenue" style={{ margin: '1rem 0 0' }}>
          {t.estado === 'pendiente' && esActual ? 'Inicie el trabajo para empezar esta etapa.' : 'Esta etapa se abrirá cuando terminen las anteriores.'}
        </p>
      )}

      {editable && ultima && (
        <Editor key={ultima.id} t={t} etapa={etapa} version={ultima} opciones={opciones} catalogos={catalogos} alCambiar={alCambiar}
          alCambiarSucio={alCambiarSucio} alOmitir={etapa.opcional ? omitir : undefined} />
      )}

      {anteriores.length > 0 && (
        <div className="versiones">
          {anteriores.map((v, i) => <Version key={v.id} v={v} etapa={etapa} abierta={i === 0 && !editable} esFinal={v.id === t.version_final_id} puedeDescargar={t.permisos.descargar} />)}
        </div>
      )}
    </section>
  );
}

/** Texto del guion con su conteo: cuánto dura leído en voz alta. */
function medida(texto: string) {
  const palabras = texto.trim() ? texto.trim().split(/\s+/).length : 0;
  const segundos = Math.round((palabras / 150) * 60);
  const duracion = segundos < 60 ? `${segundos} s` : `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
  return palabras ? `${palabras} ${palabras === 1 ? 'palabra' : 'palabras'} · unos ${duracion} leído en voz alta` : 'Sin texto todavía';
}

function Editor({ t, etapa, version, opciones, catalogos, alCambiar, alCambiarSucio, alOmitir }: {
  t: TrabajoDetalle; etapa: EtapaTrabajo; version: VersionEtapa; opciones: OpcionesTrabajo | null; catalogos: Catalogos | null;
  alCambiar: () => void; alCambiarSucio?: (sucio: boolean) => void; alOmitir?: () => void;
}) {
  const avisar = useAvisos();
  const { usuario } = useSesion();
  const [texto, setTexto] = useState(version.contenido_texto ?? '');
  const [enlace, setEnlace] = useState(version.enlace_externo ?? '');
  const [notas, setNotas] = useState(version.notas ?? '');
  const [pub, setPub] = useState({ tipo: '', canalId: '', fecha: hoyISO(), enlace: '', cantidad: '', sedeId: '', notas: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState<'guardar' | 'terminar' | null>(null);

  const sucio = texto !== (version.contenido_texto ?? '') || enlace.trim() !== (version.enlace_externo ?? '') || notas.trim() !== (version.notas ?? '');
  const esPublicacion = etapa.tipo === 'publicacion';
  const aRevision = etapa.niveles.length > 0 && !esPublicacion;
  const conEnlace = etapa.tipo === 'produccion' && (etapa.permite_enlace || etapa.requiere_archivo);
  const conTexto = etapa.tipo === 'produccion' && etapa.permite_texto;
  const conArchivos = etapa.tipo === 'produccion';
  const faltaMaterial = etapa.requiere_archivo && !version.archivos.length && !enlace.trim();

  const guardar = async () => {
    await api.put(`/trabajos/${t.codigo}/versiones/${version.id}`, {
      contenidoTexto: conTexto ? texto : undefined, enlaceExterno: conEnlace ? enlace.trim() : undefined, notas,
    });
  };

  const alGuardar = async () => {
    setError('');
    setOcupado('guardar');
    try {
      await guardar();
      avisar('Borrador guardado.');
      alCambiar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(null);
    }
  };

  const alTerminar = async () => {
    setError('');
    if (faltaMaterial) {
      return setError('Suba el archivo (arrástrelo a la etapa) o agregue un enlace antes de terminar.');
    }
    if (esPublicacion) {
      if (!pub.tipo) return setError('Indique qué se hizo (publicado, impreso, entregado o instalado).');
      if (!pub.canalId) return setError('Elija el canal de publicación o entrega.');
      if (!pub.fecha) return setError('Indique la fecha en que se publicó o entregó.');
      if (pub.cantidad && (!/^\d+$/.test(pub.cantidad.trim()) || Number(pub.cantidad.trim()) < 1)) {
        return setError('La cantidad debe ser un número entero mayor que cero.');
      }
    }
    setOcupado('terminar');
    try {
      if (sucio) await guardar();
      const r = await api.post<{ estado: string; enRevision: boolean }>(`/trabajos/${t.codigo}/etapas/${etapa.id}/terminar`,
        esPublicacion ? { publicacion: pub } : {});
      alCambiarSucio?.(false);
      avisar(r.enRevision ? `${etapa.nombre} enviada a revisión.` : esPublicacion ? 'Registrado. El trabajo quedó cerrado.' : `${etapa.nombre} terminada.`);
      alCambiar();
    } catch (err) {
      setError(mensajeDe(err));
      alCambiar();
    } finally {
      setOcupado(null);
    }
  };

  // Avisa al padre y al navegador si hay cambios sin guardar en el borrador
  useEffect(() => {
    alCambiarSucio?.(sucio);
    if (!sucio) return;
    const avisarSalida = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisarSalida);
    return () => window.removeEventListener('beforeunload', avisarSalida);
  }, [sucio, alCambiarSucio]);
  useEffect(() => () => { alCambiarSucio?.(false); }, [alCambiarSucio]);

  // Ctrl+S guarda el borrador (usa ref para no re-registrar el listener en cada tecla)
  const guardarAtajoRef = useRef(() => {});
  guardarAtajoRef.current = () => { if (sucio && !ocupado) void alGuardar(); };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (hayCapaAbierta()) return;
        e.preventDefault();
        guardarAtajoRef.current();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  const poner = (campo: keyof typeof pub) => (e: { target: { value: string } }) => setPub({ ...pub, [campo]: e.target.value });

  return (
    <div className="editor entrar">
      <div className="editor-cabecera">
        <strong>Versión {version.numero} · en trabajo</strong>
        <span className="tenue">{sucio ? 'Cambios sin guardar' : `Guardado ${verFechaHora(version.actualizado_en)}`}</span>
      </div>
      {error && <p className="aviso aviso-error">{error}</p>}

      {conTexto && (
        <Campo etiqueta={etapa.codigo === 'GUION' ? 'Guion' : 'Contenido'} ayuda={medida(texto)}>
          <textarea className="guion" rows={14} value={texto} onChange={e => setTexto(e.target.value)} maxLength={100000}
            placeholder={'ESCENA 1 — …\n\nLOCUCIÓN: …\n\nTEXTO EN PANTALLA: …'} />
        </Campo>
      )}
      {conArchivos && (t.permisos.subir ? (
        <ZonaArchivos destino={{ tipo: 'version', trabajo: t.codigo, versionId: version.id }} archivos={version.archivos} alCambiar={alCambiar}
          puedeDescargar={t.permisos.descargar} puedeQuitar={a => t.permisos.quitarArchivos || a.subido_por_usuario_id === usuario?.id}
          titulo={etapa.requiere_archivo ? 'Archivos de esta versión' : 'Archivos (opcional)'}
          ayuda="Se guardan solos en la carpeta del trabajo en la NAS, con el nombre ordenado. Videos, diseños, audios o documentos." />
      ) : version.archivos.length > 0 && (
        <div className="campo">
          <span className="campo-etiqueta">Archivos de esta versión</span>
          <ListaArchivos archivos={version.archivos} puedeDescargar={t.permisos.descargar} />
        </div>
      ))}
      {conEnlace && (
        <Campo etiqueta={etapa.requiere_archivo && !t.permisos.subir ? 'Enlace al archivo' : 'Enlace (opcional)'}
          ayuda={etapa.requiere_archivo ? 'Si el material está fuera (Drive, Frame.io, Canva), el enlace también vale para enviar la etapa.' : 'Drive, Frame.io, Canva u otro.'}>
          <input type="url" value={enlace} onChange={e => setEnlace(e.target.value)} maxLength={500} placeholder="https://" />
        </Campo>
      )}

      {esPublicacion && (t.permisos.publicar ? (
        <>
          <div className="fila">
            <Campo etiqueta="Qué se hizo" obligatorio>
              <select value={pub.tipo} onChange={poner('tipo')}>
                <option value="">Elija</option>
                {Object.entries(opciones?.tiposPublicacion ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Canal" obligatorio>
              <select value={pub.canalId} onChange={poner('canalId')}>
                <option value="">Elija</option>
                {opciones?.canales.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Fecha" obligatorio>
              <input type="date" max={hoyISO()} value={pub.fecha} onChange={poner('fecha')} />
            </Campo>
          </div>
          <div className="fila">
            <Campo etiqueta="Enlace de la publicación">
              <input type="url" value={pub.enlace} onChange={poner('enlace')} maxLength={500} placeholder="https://" />
            </Campo>
            <Campo etiqueta="Cantidad" ayuda="Para impresos o entregas.">
              <input inputMode="numeric" value={pub.cantidad} onChange={e => setPub({ ...pub, cantidad: e.target.value.replace(/\D/g, '') })} maxLength={6} />
            </Campo>
            <Campo etiqueta="Sede">
              <select value={pub.sedeId} onChange={poner('sedeId')}>
                <option value="">No aplica</option>
                {catalogos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </Campo>
          </div>
        </>
      ) : <p className="aviso aviso-alerta">Solo quien registra publicaciones puede cerrar esta etapa.</p>)}

      {(!esPublicacion || t.permisos.publicar) && (
        <Campo etiqueta={esPublicacion ? 'Notas' : aRevision ? 'Nota para quien revisa (opcional)' : 'Notas (opcional)'}>
          <textarea rows={2} value={esPublicacion ? pub.notas : notas} maxLength={esPublicacion ? 1000 : 2000}
            onChange={e => (esPublicacion ? setPub({ ...pub, notas: e.target.value }) : setNotas(e.target.value))} />
        </Campo>
      )}

      <div className="acciones">
        {alOmitir && <button type="button" className="boton boton-secundario" onClick={alOmitir} disabled={!!ocupado}>Omitir etapa</button>}
        {!esPublicacion && (
          <button type="button" className="boton boton-secundario" onClick={alGuardar} disabled={!sucio || !!ocupado}>
            {ocupado === 'guardar' ? 'Guardando…' : 'Guardar borrador'}
          </button>
        )}
        {(!esPublicacion || t.permisos.publicar) && (
          <button type="button" className="boton" onClick={alTerminar} disabled={!!ocupado}
            title={faltaMaterial ? 'Falta subir el archivo o poner el enlace' : undefined}>
            <Icono nombre={aRevision ? 'aprobar' : 'check'} />
            {ocupado === 'terminar' ? 'Enviando…' : aRevision ? 'Enviar a revisión' : esPublicacion ? 'Registrar y cerrar' : 'Terminar etapa'}
          </button>
        )}
      </div>
    </div>
  );
}

function Version({ v, etapa, abierta, esFinal, puedeDescargar }: { v: VersionEtapa; etapa: EtapaTrabajo; abierta: boolean; esFinal: boolean; puedeDescargar: boolean }) {
  const nivelPendiente = v.estado === 'enviada' ? etapa.niveles.find(n => n.nivel === v.nivel_pendiente) : null;
  const vacia = !v.contenido_texto && !v.enlace_externo && !v.notas && !v.decisiones.length && !v.archivos.length;
  return (
    <details className="version" open={abierta}>
      <summary>
        <span><strong>Versión {v.numero}</strong>{esFinal && <span className="chip" style={{ marginLeft: '.4rem' }}>Versión final</span>}</span>
        <span className="botonera" style={{ gap: '.4rem' }}>
          <span className="tenue" style={{ fontSize: '.8rem' }}>{v.autor ? `${v.autor} · ` : ''}{verFechaHora(v.enviada_en ?? v.cerrada_en ?? v.actualizado_en)}</span>
          <EstadoEtiqueta estado={`v-${v.estado}`} texto={nivelPendiente ? `Espera: ${nivelPendiente.nombre}` : ESTADOS_VERSION[v.estado] ?? v.estado} />
        </span>
      </summary>
      <div className="version-cuerpo">
        {v.contenido_texto && <pre className="guion-lectura">{v.contenido_texto}</pre>}
        <ListaArchivos archivos={v.archivos} puedeDescargar={puedeDescargar} />
        {urlSegura(v.enlace_externo) && (
          <a href={urlSegura(v.enlace_externo)!} target="_blank" rel="noopener noreferrer" className="enlace-material"><Icono nombre="externo" tamano={16} />Abrir el material</a>
        )}
        {v.notas && <p className="tenue" style={{ margin: 0 }}><strong>Nota:</strong> {v.notas}</p>}
        {vacia && <p className="tenue" style={{ margin: 0 }}>Sin contenido registrado.</p>}
        {v.decisiones.map(d => <Decision key={d.id} d={d} puedeDescargar={puedeDescargar} />)}
      </div>
    </details>
  );
}

export function Decision({ d, puedeDescargar = false }: { d: DecisionVersion; puedeDescargar?: boolean }) {
  return (
    <div className={`decision decision-${d.decision}`}>
      <div>
        <strong>{d.aprobador}</strong> {DECISIONES[d.decision].toLowerCase()}
        {d.nivel_nombre ? ` · ${d.nivel_nombre}` : ''}
        <span className="tenue"> · {verFechaHora(d.decidido_en)}</span>
      </div>
      {(d.motivo || d.comentario) && <p className="texto-largo" style={{ margin: '.25rem 0 0' }}>{[d.motivo, d.comentario].filter(Boolean).join('. ')}</p>}
      {d.etapa_retorno && <div className="tenue" style={{ fontSize: '.82rem' }}>Se rehace desde: {d.etapa_retorno}</div>}
      {d.registrado_por_tercero && (
        <div className="tenue" style={{ fontSize: '.82rem' }}>Lo comunicó {CANALES_DECISION[d.canal] ?? d.canal} · lo registró {d.registrado_por ?? 'otra persona'}</div>
      )}
      {d.por_delegacion_de && <div className="tenue" style={{ fontSize: '.82rem' }}>Por delegación de {d.por_delegacion_de}</div>}
      {d.evidencia && (
        <div className="evidencia">
          <span className="tenue" style={{ fontSize: '.82rem' }}>Evidencia de la decisión</span>
          <ListaArchivos archivos={[d.evidencia]} puedeDescargar={puedeDescargar} />
        </div>
      )}
    </div>
  );
}
