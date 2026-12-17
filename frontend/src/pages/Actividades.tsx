import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, esAborto, mensajeDe, type ActividadVista, type Catalogos, type OpcionesActividad, type SemanaActividades, type TrabajoResumen } from '../services/api';
import { hoyISO, verFecha } from '../services/formato';
import { useSesion } from '../services/sesion';
import { Avatar, Campo, Equipo, Esqueleto, Vacio } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Cabecera } from '../components/Cabecera';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';

const fechaValida = (v: string | null): v is string => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const lunesDe = (fecha: string) => sumarDias(fecha, -((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7));
const diaCorto = new Intl.DateTimeFormat('es-PE', { weekday: 'short', timeZone: 'UTC' });
const minutosDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

export function verDuracion(min: number | null) {
  if (!min) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

const donde = (a: ActividadVista) => a.sede ?? a.lugar ?? a.lugar_texto;

/**
 * Actividades con horas (grabaciones, reuniones, eventos, apoyo...) vistas por semana.
 * Lo programado es el plan de la semana; lo realizado suma horas a cada persona que participó.
 */
export function Actividades() {
  const { usuario } = useSesion();
  const [params, setParams] = useSearchParams();
  const semanaParam = params.get('semana');
  const semana = lunesDe(fechaValida(semanaParam) ? semanaParam : hoyISO());
  const persona = params.get('persona') ?? '';
  const tipo = params.get('tipo') ?? '';
  const [datos, setDatos] = useState<SemanaActividades | null>(null);
  const [opciones, setOpciones] = useState<OpcionesActividad | null>(null);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState<{ actividad: ActividadVista | null; fecha: string } | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const q = new URLSearchParams({ desde: semana, hasta: sumarDias(semana, 6) });
    if (persona) q.set('persona', persona === 'yo' ? String(usuario?.persona_id ?? '') : persona);
    if (tipo) q.set('tipo', tipo);
    api.get<SemanaActividades>(`/actividades?${q}`, ctrl.signal)
      .then(d => { if (!ctrl.signal.aborted) { setDatos(d); setError(''); } })
      .catch(e => { if (!esAborto(e)) setError(mensajeDe(e)); });
  }, [semana, persona, tipo, usuario?.persona_id]);
  useEffect(() => {
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);
  const cargarOpciones = useCallback(() => { api.get<OpcionesActividad>('/actividades/opciones').then(setOpciones).catch(() => setOpciones(null)); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    cargarOpciones();
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(setCatalogos).catch(() => {});
    return () => ctrl.abort();
  }, [cargarOpciones]);

  const cambiar = (clave: string, valor: string) => {
    const p = new URLSearchParams(params);
    if (valor) p.set(clave, valor); else p.delete(clave);
    setParams(p, { replace: true });
  };
  const hoy = hoyISO();
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(semana, i));
  const esEstaSemana = semana === lunesDe(hoy);

  return (
    <div className="pagina">
      <Cabecera icono="calendario" titulo="Actividades" acciones={datos?.puedeRegistrar && !abierta && (
        <button type="button" className="boton" onClick={() => setAbierta({ actividad: null, fecha: esEstaSemana ? hoy : semana })}>
          <Icono nombre="mas" />Registrar actividad
        </button>
      )}>
        Grabaciones, reuniones, eventos y apoyos: lo que está programado y las horas de lo que ya se hizo.
      </Cabecera>

      {abierta && (
        <Formulario key={abierta.actividad?.id ?? `nueva-${abierta.fecha}`} actividad={abierta.actividad} fecha={abierta.fecha} opciones={opciones}
          catalogos={catalogos} porOtro={!!datos?.puedeRegistrarPorOtro} alCerrar={() => setAbierta(null)}
          alGuardar={() => { setAbierta(null); cargar(); cargarOpciones(); }} />
      )}

      <div className="barra-filtros">
        <div className="herramientas">
          <div className="botonera">
            <div className="semana-nav">
              <button type="button" className="boton-icono" onClick={() => cambiar('semana', sumarDias(semana, -7))} title="Semana anterior" aria-label="Semana anterior"><Icono nombre="atras" /></button>
              <strong>{verFecha(semana)} – {verFecha(sumarDias(semana, 6))}</strong>
              <button type="button" className="boton-icono girado" onClick={() => cambiar('semana', sumarDias(semana, 7))} title="Semana siguiente" aria-label="Semana siguiente"><Icono nombre="atras" /></button>
            </div>
            {!esEstaSemana && <button type="button" className="boton boton-chico boton-secundario" onClick={() => cambiar('semana', '')}>Esta semana</button>}
          </div>
          <div className="botonera">
            <select aria-label="De quién" value={persona} onChange={e => cambiar('persona', e.target.value)} style={{ width: 'auto', maxWidth: '100%' }}>
              <option value="">Todo el equipo</option>
              <option value="yo">Mis actividades</option>
              {catalogos?.responsables?.filter(p => p.id !== usuario?.persona_id).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
            <select aria-label="Tipo de actividad" value={tipo} onChange={e => cambiar('tipo', e.target.value)} style={{ width: 'auto', maxWidth: '100%' }}>
              <option value="">Todos los tipos</option>
              {opciones?.tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
          </div>
        </div>
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}
      {!datos && !error && <div className="tarjeta"><Esqueleto lineas={6} /></div>}

      {datos && (
        <>
          <div className="semana entrar" role="list" aria-label="Actividades de la semana">
            {dias.map(dia => {
              const delDia = datos.actividades.filter(a => a.fecha === dia);
              return (
                <section key={dia} className={`dia ${dia === hoy ? 'dia-hoy' : ''} ${dia < hoy ? 'dia-pasado' : ''}`} role="listitem">
                  <header className="dia-cabecera">
                    <span><strong>{diaCorto.format(new Date(`${dia}T12:00:00Z`)).replace('.', '')}</strong> {Number(dia.slice(8))}</span>
                    {datos.puedeRegistrar && (
                      <button type="button" className="boton-icono" onClick={() => { setAbierta({ actividad: null, fecha: dia }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        title={`Agregar el ${verFecha(dia)}`} aria-label={`Agregar actividad el ${verFecha(dia)}`}><Icono nombre="mas" tamano={16} /></button>
                    )}
                  </header>
                  {delDia.map(a => <Ficha key={a.id} a={a} alAbrir={() => { setAbierta({ actividad: a, fecha: a.fecha }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />)}
                  {!delDia.length && <span className="dia-vacio">—</span>}
                </section>
              );
            })}
          </div>

          <section className="tarjeta">
            <div className="titulo-seccion" style={{ marginBottom: '.65rem' }}>
              <h2>Horas de la semana</h2>
              {datos.horas.length > 0 && (
                <span className="tenue" style={{ fontSize: '.86rem', fontVariantNumeric: 'tabular-nums' }}>
                  Total hechas: <strong>{verDuracion(datos.horas.reduce((s, h) => s + h.realizadas_min, 0))}</strong>
                </span>
              )}
            </div>
            {datos.horas.length === 0 ? (
              <Vacio personaje="bruno" titulo={datos.actividades.length ? 'Actividades canceladas' : 'Semana sin actividades'}
                icono={<Icono nombre="calendario" tamano={36} />}>
                {datos.actividades.length ? 'Las actividades de esta semana están canceladas.' : 'Todavía no hay actividades registradas en esta semana.'}
              </Vacio>
            ) : (() => {
              const maxMin = Math.max(...datos.horas.map(h => h.realizadas_min + h.programadas_min), 60);
              return (
                <div className="tabla-envoltura" style={{ boxShadow: 'none' }}>
                  <table className="tabla">
                    <thead><tr><th>Persona</th><th>Distribución</th><th>Hechas</th><th>Programadas</th><th>Actividades</th></tr></thead>
                    <tbody>
                      {datos.horas.map(h => (
                        <tr key={h.persona_id}>
                          <td><span className="celda-persona"><Avatar nombre={h.nombre} chico />{h.nombre}</span></td>
                          <td style={{ minWidth: 140 }}>
                            <div className="barra-horas" title={`${verDuracion(h.realizadas_min)} hechas · ${verDuracion(h.programadas_min)} programadas`}>
                              {h.realizadas_min > 0 && <span className="barra-horas-hechas" style={{ width: `${(h.realizadas_min / maxMin) * 100}%` }} />}
                              {h.programadas_min > 0 && <span className="barra-horas-prog" style={{ width: `${(h.programadas_min / maxMin) * 100}%` }} />}
                            </div>
                          </td>
                          <td><strong>{verDuracion(h.realizadas_min)}</strong></td>
                          <td className="tenue">{verDuracion(h.programadas_min)}</td>
                          <td>{h.actividades}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
            <p className="campo-ayuda" style={{ margin: '.6rem 0 0' }}>Cuando una actividad la hacen varios, las horas cuentan para cada persona que participó.</p>
          </section>
        </>
      )}
    </div>
  );
}

function Ficha({ a, alAbrir }: { a: ActividadVista; alAbrir: () => void }) {
  const lugar = donde(a);
  return (
    <button type="button" className={`actividad actividad-${a.estado}`} style={{ borderLeftColor: a.color ?? undefined }} onClick={alAbrir}
      title={a.puedeEditar ? 'Abrir para cambiar' : 'Ver detalle'}>
      <span className="actividad-hora">
        {a.hora_inicio ? `${a.hora_inicio}${a.hora_fin ? `–${a.hora_fin}` : ''}` : verDuracion(a.duracion_min)}
        {a.estado === 'programada' && <span className="chip chip-ambar">Programada</span>}
        {a.estado === 'cancelada' && <span className="chip chip-gris">Cancelada</span>}
      </span>
      <strong className="actividad-titulo">{a.titulo}</strong>
      <span className="tenue">{a.tipo}{lugar ? ` · ${lugar}` : ''}</span>
      <span className="actividad-pie">
        <Equipo nombres={[a.responsable, ...a.participantes.map(p => p.nombre)]} max={4} />
        {a.hora_inicio && a.duracion_min ? <span className="tenue">{verDuracion(a.duracion_min)}</span> : null}
      </span>
    </button>
  );
}

function Formulario({ actividad: a, fecha, opciones, catalogos, porOtro, alCerrar, alGuardar }: {
  actividad: ActividadVista | null; fecha: string; opciones: OpcionesActividad | null; catalogos: Catalogos | null; porOtro: boolean;
  alCerrar: () => void; alGuardar: () => void;
}) {
  const avisar = useAvisos();
  const { usuario } = useSesion();
  const { pedirTexto } = useDialogo();
  const hoy = hoyISO();
  const soloLectura = !!a && !a.puedeEditar;
  const [d, setD] = useState({
    tipoActividadId: a ? String(a.tipo_actividad_id) : '',
    titulo: a?.titulo ?? '',
    descripcion: a?.descripcion ?? '',
    trabajoCodigo: a?.trabajo_codigo ?? '',
    responsablePersonaId: String(a?.responsable_persona_id ?? usuario?.persona_id ?? ''),
    fecha: a?.fecha ?? fecha,
    horaInicio: a?.hora_inicio ?? '',
    horaFin: a?.hora_fin ?? '',
    duracionMin: a && !a.hora_fin && a.duracion_min ? String(a.duracion_min) : '',
    lugar: a?.sede_id ? `s:${a.sede_id}` : a?.lugar_id ? `l:${a.lugar_id}` : a?.lugar_texto ? 'otro' : '',
    lugarTexto: a?.lugar_texto ?? '',
    otrasPersonas: a?.otras_personas ?? '',
  });
  const [estado, setEstado] = useState<'programada' | 'realizada'>(a ? (a.estado === 'realizada' ? 'realizada' : 'programada') : fecha > hoy ? 'programada' : 'realizada');
  const [participantes, setParticipantes] = useState<number[]>(a?.participantes.map(p => p.persona_id) ?? []);
  const [guardarLugar, setGuardarLugar] = useState(true);
  const [confidencial, setConfidencial] = useState(a?.confidencial ?? false);
  const [trabajos, setTrabajos] = useState<TrabajoResumen[]>([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (soloLectura) return;
    api.get<{ trabajos: TrabajoResumen[] }>('/trabajos?estado=pendiente,en_curso,en_revision,por_corregir,en_pausa')
      .then(r => setTrabajos(r.trabajos)).catch(() => setTrabajos([]));
  }, [soloLectura]);

  const cambiar = (campo: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [campo]: e.target.value });
  const tipo = opciones?.tipos.find(t => String(t.id) === d.tipoActividadId);
  const conHoras = !!d.horaInicio && !!d.horaFin;
  const calculada = conHoras && minutosDe(d.horaFin) > minutosDe(d.horaInicio) ? minutosDe(d.horaFin) - minutosDe(d.horaInicio) : null;
  const personas = (catalogos?.responsables ?? []).filter(p => String(p.id) !== d.responsablePersonaId);
  const alternar = (id: number) => setParticipantes(participantes.includes(id) ? participantes.filter(x => x !== id) : [...participantes, id]);

  const cuerpo = (nuevoEstado: string, motivoCancelacion?: string) => ({
    tipoActividadId: d.tipoActividadId, titulo: d.titulo, descripcion: d.descripcion, trabajoCodigo: d.trabajoCodigo.trim().toUpperCase(),
    responsablePersonaId: porOtro ? d.responsablePersonaId : undefined,
    fecha: d.fecha, horaInicio: d.horaInicio, horaFin: d.horaFin, duracionMin: conHoras ? '' : d.duracionMin,
    sedeId: d.lugar.startsWith('s:') ? d.lugar.slice(2) : '', lugarId: d.lugar.startsWith('l:') ? d.lugar.slice(2) : '',
    lugarTexto: d.lugar === 'otro' ? d.lugarTexto : '', guardarLugar: d.lugar === 'otro' && guardarLugar,
    estado: nuevoEstado, motivoCancelacion, participantes, otrasPersonas: d.otrasPersonas, confidencial,
  });

  const guardar = async (nuevoEstado: string, motivo?: string) => {
    setError('');
    if (nuevoEstado !== 'cancelada') {
      if (!d.tipoActividadId) return setError('Elija el tipo de actividad.');
      if (d.titulo.trim().length < 3) return setError('Describa de qué trató la actividad.');
      if (d.horaFin && !d.horaInicio) return setError('Indique la hora de inicio.');
      if (conHoras && calculada === null) return setError('La hora final debe ser posterior a la hora de inicio.');
      if (nuevoEstado === 'realizada' && !calculada && !Number(d.duracionMin)) return setError('Indique las horas o cuánto duró la actividad.');
      if (tipo?.requiere_lugar && !d.lugar) return setError(`Indique dónde es (${tipo.nombre.toLowerCase()} requiere sede o lugar).`);
      if (d.lugar === 'otro' && !d.lugarTexto.trim()) return setError('Escriba el nombre del lugar.');
    }
    setEnviando(true);
    try {
      if (a) await api.put(`/actividades/${a.id}`, cuerpo(nuevoEstado, motivo));
      else await api.post('/actividades', cuerpo(nuevoEstado));
      avisar(nuevoEstado === 'cancelada' ? 'Actividad cancelada.' : a ? 'Cambios guardados.' : nuevoEstado === 'programada' ? 'Actividad programada.' : 'Actividad registrada.');
      alGuardar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };
  const enviar = (e: FormEvent) => { e.preventDefault(); void guardar(estado); };
  const cancelarActividad = async () => {
    const motivo = await pedirTexto({ titulo: 'Cancelar la actividad', texto: 'Queda en el historial como cancelada y no suma horas.', aceptar: 'Cancelar actividad', campo: { etiqueta: 'Motivo (opcional)' } });
    if (motivo !== null) void guardar('cancelada', motivo);
  };

  return (
    <form className="tarjeta pila entrar" style={{ gap: '.8rem' }} onSubmit={enviar}>
      <div className="titulo-seccion">
        <h2 style={{ margin: 0 }}><Icono nombre="calendario" />{soloLectura ? 'Actividad' : a ? 'Cambiar actividad' : 'Registrar actividad'}</h2>
        {a?.estado === 'cancelada' && <span className="chip chip-gris">Cancelada{a.motivo_cancelacion ? `: ${a.motivo_cancelacion}` : ''}</span>}
      </div>
      {error && <p className="aviso aviso-error">{error}</p>}
      <fieldset disabled={soloLectura || enviando} className="pila sin-marco" style={{ gap: '.8rem' }}>
        <div className="pestanas" style={{ alignSelf: 'flex-start' }} role="radiogroup" aria-label="¿Ya se hizo?">
          <button type="button" role="radio" aria-checked={estado === 'realizada'} className={estado === 'realizada' ? 'activa' : ''} onClick={() => setEstado('realizada')}>Ya se hizo</button>
          <button type="button" role="radio" aria-checked={estado === 'programada'} className={estado === 'programada' ? 'activa' : ''} onClick={() => setEstado('programada')}>Está programada</button>
        </div>
        <div className="fila">
          <Campo etiqueta="Tipo" obligatorio>
            <select value={d.tipoActividadId} onChange={cambiar('tipoActividadId')} required>
              <option value="">Elija</option>
              {opciones?.tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="De qué trató" obligatorio>
            <input value={d.titulo} onChange={cambiar('titulo')} maxLength={150} required placeholder="Ej. Grabación de testimonios en Lince" />
          </Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Fecha" obligatorio>
            <input type="date" value={d.fecha} onChange={cambiar('fecha')} max={estado === 'realizada' ? hoy : undefined} required />
          </Campo>
          <Campo etiqueta="Desde"><input type="time" value={d.horaInicio} onChange={cambiar('horaInicio')} /></Campo>
          <Campo etiqueta="Hasta"><input type="time" value={d.horaFin} onChange={cambiar('horaFin')} /></Campo>
          <Campo etiqueta="Duración (minutos)" obligatorio={estado === 'realizada' && !conHoras}
            ayuda={conHoras ? (calculada ? `Se calcula sola: ${verDuracion(calculada)}` : 'La hora final debe ser posterior a la inicial') : 'Si no recuerda las horas, ponga solo cuánto duró.'}>
            <input inputMode="numeric" value={conHoras ? String(calculada ?? '') : d.duracionMin}
              onChange={e => setD({ ...d, duracionMin: e.target.value.replace(/\D/g, '') })} disabled={conHoras} maxLength={4} />
          </Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Dónde" obligatorio={!!tipo?.requiere_lugar}>
            <select value={d.lugar} onChange={cambiar('lugar')}>
              <option value="">{tipo?.requiere_lugar ? 'Elija' : 'No aplica'}</option>
              <optgroup label="Sedes">{catalogos?.sedes.map(s => <option key={s.id} value={`s:${s.id}`}>{s.nombre}</option>)}</optgroup>
              {!!opciones?.lugares.length && (
                <optgroup label="Lugares registrados">{opciones.lugares.map(l => <option key={l.id} value={`l:${l.id}`}>{l.nombre}</option>)}</optgroup>
              )}
              <option value="otro">Otro lugar (escribirlo)</option>
            </select>
          </Campo>
          {d.lugar === 'otro' && (
            <div className="campo">
              <Campo etiqueta="Lugar" obligatorio>
                <input value={d.lugarTexto} onChange={cambiar('lugarTexto')} maxLength={150} placeholder="Ej. Parque Kennedy, Miraflores" />
              </Campo>
              <label className="casilla"><input type="checkbox" checked={guardarLugar} onChange={e => setGuardarLugar(e.target.checked)} />Guardarlo para elegirlo la próxima vez</label>
            </div>
          )}
          {porOtro && (
            <Campo etiqueta="Quién la lleva">
              <select value={d.responsablePersonaId} onChange={e => { setD({ ...d, responsablePersonaId: e.target.value }); setParticipantes(participantes.filter(p => String(p) !== e.target.value)); }}>
                {catalogos?.responsables?.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>
          )}
        </div>
        <div className="campo">
          <span className="campo-etiqueta">Quiénes más participaron <span className="tenue" style={{ fontWeight: 400 }}>· {participantes.length ? `${participantes.length + 1} personas` : 'opcional'}</span></span>
          <div className="chips" role="group" aria-label="Participantes del equipo">
            {personas.map(p => (
              <label key={p.id} className="opcion opcion-persona">
                <input type="checkbox" checked={participantes.includes(p.id)} onChange={() => alternar(p.id)} />
                <Avatar nombre={p.nombre} chico /><span>{p.nombre}</span>
              </label>
            ))}
          </div>
          <span className="campo-ayuda">Las horas cuentan para cada persona marcada.</span>
        </div>
        <div className="fila">
          <Campo etiqueta="Talentos u otras personas" ayuda="Doctores, modelos, actores o proveedores que estuvieron y no son del equipo.">
            <input value={d.otrasPersonas} onChange={cambiar('otrasPersonas')} maxLength={500} />
          </Campo>
          <Campo etiqueta="Trabajo relacionado" ayuda="Opcional. Escriba el código o elija de la lista.">
            <input value={d.trabajoCodigo} onChange={cambiar('trabajoCodigo')} list="trabajos-abiertos" maxLength={13} placeholder="TR-2026-00001" />
            <datalist id="trabajos-abiertos">{trabajos.map(t => <option key={t.id} value={t.codigo}>{t.titulo}</option>)}</datalist>
          </Campo>
        </div>
        <Campo etiqueta="Detalle (opcional)">
          <textarea rows={2} value={d.descripcion} onChange={cambiar('descripcion')} maxLength={3000} />
        </Campo>
        <label className="casilla"><input type="checkbox" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />Confidencial: solo la ven quienes participan y quienes dirigen</label>
      </fieldset>
      {a?.trabajo_codigo && soloLectura && <p style={{ margin: 0 }}>Trabajo: <Link className="codigo" to={`/trabajos/${a.trabajo_codigo}`}>{a.trabajo_codigo}</Link> · {a.trabajo_titulo}</p>}
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>{soloLectura ? 'Cerrar' : 'Volver'}</button>
        {a && !soloLectura && a.estado !== 'cancelada' && (
          <button type="button" className="boton boton-peligro" onClick={cancelarActividad} disabled={enviando}>Cancelar actividad</button>
        )}
        {!soloLectura && (
          <button className="boton" disabled={enviando}>
            <Icono nombre="check" />{enviando ? 'Guardando…' : a?.estado === 'programada' && estado === 'realizada' ? 'Marcar como hecha' : estado === 'programada' ? 'Guardar en el plan' : 'Guardar'}
          </button>
        )}
      </div>
    </form>
  );
}
