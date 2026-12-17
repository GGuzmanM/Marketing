import { Fragment, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, mensajeDe, type Catalogos, type OpcionesTrabajo, type TrabajoDetalle } from '../../services/api';
import { ESTADOS, PRIORIDADES, hoyISO, verFecha } from '../../services/formato';
import { Avatar, Campo, EstadoEtiqueta } from '../Campo';
import { CamposPieza } from './CamposPieza';
import { SelectorEquipo } from './SelectorEquipo';
import { Icono } from '../Icono';
import { useAvisos } from '../Avisos';
import { CopiarRuta } from '../Archivos';

/** Ficha del trabajo: qué es, para cuándo y quiénes participan. Se edita en el mismo lugar. */
export function DatosTrabajo({ t, opciones, catalogos, alCambiar }: {
  t: TrabajoDetalle; opciones: OpcionesTrabajo | null; catalogos: Catalogos | null; alCambiar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const campos = (t.tipo_pieza_grupo && opciones?.camposPorGrupo[t.tipo_pieza_grupo]) || [];
  const implicados = t.participantes.filter(p => p.rol === 'implicado');
  // Etapas que lleva otra persona distinta del responsable del trabajo
  const porEtapa = t.etapas.filter(e => e.responsable && e.responsable_persona_id !== t.responsable_persona_id && e.estado !== 'omitida');

  if (editando) return <Formulario t={t} opciones={opciones} catalogos={catalogos} alCerrar={() => setEditando(false)} alGuardar={() => { setEditando(false); alCambiar(); }} />;

  return (
    <section className="tarjeta">
      <div className="titulo-seccion" style={{ marginBottom: '.6rem' }}>
        <h2 style={{ margin: 0 }}>Ficha</h2>
        {t.permisos.editar && <button type="button" className="boton-texto" onClick={() => setEditando(true)}>Editar</button>}
      </div>
      {t.descripcion && <p className="texto-largo">{t.descripcion}</p>}
      <dl className="datos">
        <dt>Flujo</dt><dd>{t.plantilla} · {t.area}</dd>
        <dt>Tipo de pieza</dt><dd>{t.tipo_pieza ?? 'Sin definir'}</dd>
        {campos.filter(c => t.datos[c.clave]).map(c => (<Fragment key={c.clave}><dt>{c.etiqueta}</dt><dd>{t.datos[c.clave]}</dd></Fragment>))}
        <dt>Responsable</dt><dd><span className="celda-persona"><Avatar nombre={t.responsable} chico />{t.responsable}</span></dd>
        {!!implicados.length && (
          <><dt>También participan</dt>
            <dd className="personas">{implicados.map(p => <span key={p.persona_id} className="celda-persona"><Avatar nombre={p.nombre} chico /><span>{p.nombre}</span></span>)}</dd></>
        )}
        {!!porEtapa.length && (
          <><dt>Por etapa</dt>
            <dd className="personas">{porEtapa.map(e => <span key={e.id} className="celda-persona"><Avatar nombre={e.responsable!} chico /><span>{e.responsable} <span className="tenue">· {e.nombre}</span></span></span>)}</dd></>
        )}
        <dt>Prioridad</dt><dd className={t.prioridad === 'urgente' ? 'texto-alerta' : ''}>{PRIORIDADES[t.prioridad]}</dd>
        <dt>Compromiso</dt>
        <dd className={t.fecha_compromiso && t.fecha_compromiso.slice(0, 10) < hoyISO() && !t.cerrado_en ? 'texto-alerta' : ''}>{verFecha(t.fecha_compromiso)}</dd>
        {t.fecha_inicio && (<><dt>Inicio</dt><dd>{verFecha(t.fecha_inicio)}</dd></>)}
        {t.ticket_codigo && (
          <><dt>Solicitud</dt><dd><Link className="codigo" to={`/solicitudes/${t.ticket_codigo}`}>{t.ticket_codigo}</Link>{t.solicitante_nombre ? ` · ${t.solicitante_nombre}` : ''}
            {t.ticket_estado && <>{' '}<EstadoEtiqueta estado={t.ticket_estado} texto={ESTADOS[t.ticket_estado] ?? t.ticket_estado} /></>}</dd></>
        )}
        <dt>Uso de IA</dt><dd>{t.usa_ia ? 'Sí' : 'No'}</dd>
        {t.carpeta && (<><dt>Carpeta en la NAS</dt><dd className="personas"><CopiarRuta ruta={t.carpeta} /></dd></>)}
        {t.estado === 'descartado' && (<><dt>Descarte</dt><dd>{[t.descarte_motivo, t.descarte_detalle].filter(Boolean).join(': ') || '—'}</dd></>)}
      </dl>
    </section>
  );
}

function Formulario({ t, opciones, catalogos, alCerrar, alGuardar }: {
  t: TrabajoDetalle; opciones: OpcionesTrabajo | null; catalogos: Catalogos | null; alCerrar: () => void; alGuardar: () => void;
}) {
  const avisar = useAvisos();
  const [d, setD] = useState({
    titulo: t.titulo, descripcion: t.descripcion ?? '', tipoPiezaId: t.tipo_pieza_id ? String(t.tipo_pieza_id) : '',
    responsablePersonaId: String(t.responsable_persona_id), prioridad: t.prioridad, fechaCompromiso: t.fecha_compromiso?.slice(0, 10) ?? '',
  });
  const [datos, setDatos] = useState<Record<string, string>>(t.datos ?? {});
  const [usaIa, setUsaIa] = useState(t.usa_ia);
  const [confidencial, setConfidencial] = useState(t.confidencial);
  const [implicados, setImplicados] = useState<number[]>(t.participantes.filter(p => p.rol === 'implicado').map(p => p.persona_id));
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const cambiar = (campo: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [campo]: e.target.value });
  const tipo = catalogos?.tiposPieza.find(x => String(x.id) === d.tipoPiezaId);
  const grupoActual = tipo?.grupo ?? (d.tipoPiezaId === String(t.tipo_pieza_id ?? '') ? t.tipo_pieza_grupo : null);
  const campos = (grupoActual && opciones?.camposPorGrupo[grupoActual]) || [];
  const tipoInactivo = !!t.tipo_pieza_id && !catalogos?.tiposPieza.some(x => x.id === t.tipo_pieza_id);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (d.titulo.trim().length < 5) return setError('El título debe tener al menos 5 caracteres.');
    setError('');
    setEnviando(true);
    try {
      const cuerpo: Record<string, unknown> = {
        ...d, usaIa,
        ...(opciones ? { datos: Object.fromEntries(campos.map(c => [c.clave, datos[c.clave] ?? '']).filter(([, v]) => v !== '')) } : {}),
        ...(t.permisos.dirigir
          ? { confidencial, implicados: implicados.filter(id => String(id) !== d.responsablePersonaId) }
          : { responsablePersonaId: undefined }),
      };
      await api.put(`/trabajos/${t.codigo}`, cuerpo);
      avisar('Cambios guardados.');
      alGuardar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="tarjeta pila" style={{ gap: '.8rem' }} onSubmit={enviar}>
      <h2 style={{ margin: 0 }}><Icono nombre="editar" />Editar ficha</h2>
      {error && <p className="aviso aviso-error">{error}</p>}
      <Campo etiqueta="Título" obligatorio><input value={d.titulo} onChange={cambiar('titulo')} maxLength={150} /></Campo>
      <Campo etiqueta="Descripción"><textarea rows={4} value={d.descripcion} onChange={cambiar('descripcion')} maxLength={5000} /></Campo>
      <div className="fila">
        <Campo etiqueta="Tipo de pieza">
          <select value={d.tipoPiezaId} onChange={cambiar('tipoPiezaId')}>
            <option value="">Sin definir</option>
            {tipoInactivo && t.tipo_pieza_id && (
              <option value={t.tipo_pieza_id}>{t.tipo_pieza} (inactivo)</option>
            )}
            {catalogos?.tiposPieza.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </Campo>
        <CamposPieza campos={campos} valores={datos} alCambiar={setDatos} />
      </div>
      <div className="fila">
        {t.permisos.dirigir && (
          <Campo etiqueta="Responsable">
            <select value={d.responsablePersonaId} onChange={e => {
              const nuevo = e.target.value;
              setD({ ...d, responsablePersonaId: nuevo });
              setImplicados(prev => prev.filter(id => String(id) !== nuevo));
            }}>
              {catalogos?.responsables?.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Prioridad">
          <select value={d.prioridad} onChange={cambiar('prioridad')}>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Compromiso"><input type="date" value={d.fechaCompromiso} onChange={cambiar('fechaCompromiso')} /></Campo>
      </div>
      {t.permisos.dirigir && (
        <SelectorEquipo personas={catalogos?.responsables ?? []} responsableId={d.responsablePersonaId} elegidos={implicados} alCambiar={setImplicados} />
      )}
      <label className="check"><input type="checkbox" checked={usaIa} onChange={e => setUsaIa(e.target.checked)} />Se usa inteligencia artificial</label>
      {t.permisos.dirigir && (
        <label className="check"><input type="checkbox" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />Confidencial</label>
      )}
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>Volver</button>
        <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}
