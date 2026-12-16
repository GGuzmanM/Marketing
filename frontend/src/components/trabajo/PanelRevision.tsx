import { useState, type FormEvent } from 'react';
import { api, mensajeDe, type ArchivoVista, type OpcionesTrabajo, type TrabajoDetalle } from '../../services/api';
import { Campo } from '../Campo';
import { Icono } from '../Icono';
import { useAvisos } from '../Avisos';
import { ListaArchivos, ZonaArchivos } from '../Archivos';

const OPCIONES = [
  { valor: 'aprobado', texto: 'Aprobar', ayuda: 'Está bien así' },
  { valor: 'observado', texto: 'Observar', ayuda: 'Hay que corregir algo' },
  { valor: 'rechazado', texto: 'Rechazar', ayuda: 'Hay que rehacerlo' },
] as const;

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Decisión sobre la versión enviada. Decide quien tiene el rol del nivel (o su delegado); el equipo puede
 * registrar la decisión que otra persona comunicó por WhatsApp o de palabra, y queda anotado quién la registró.
 */
export function PanelRevision({ t, opciones, alCambiar }: { t: TrabajoDetalle; opciones: OpcionesTrabajo | null; alCambiar: () => void }) {
  const r = t.revision;
  const avisar = useAvisos();
  const etapa = r ? t.etapas.find(e => e.id === r.etapaId) ?? null : null;
  const version = r && etapa ? etapa.versiones.find(v => v.id === r.versionId) ?? null : null;
  const [modo, setModo] = useState<'propia' | 'tercero'>(r?.puedeDecidir ? 'propia' : 'tercero');
  const [decision, setDecision] = useState('');
  const [d, setD] = useState({ motivoId: '', comentario: '', etapaRetornoId: String(etapa?.id ?? ''), canal: '', enNombreDePersonaId: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Captura o audio que respalda la decisión que comunicó otra persona
  const [evidencia, setEvidencia] = useState<ArchivoVista | null>(null);

  if (!r || !etapa || !version) return null;

  const quien = r.nivel.tipo_aprobador === 'solicitante'
    ? `el solicitante${r.solicitante ? ` (${r.solicitante})` : ''}${r.nivel.rol_alterno_nombre ? ` o ${r.nivel.rol_alterno_nombre}` : ''}`
    : [r.nivel.rol_nombre, r.nivel.rol_alterno_nombre].filter(Boolean).join(' o ');

  if (!r.puedeDecidir && !r.puedeRegistrar) {
    return (
      <section className="tarjeta panel-revision">
        <h2 style={{ margin: 0 }}><Icono nombre="reloj" />Esperando decisión</h2>
        <p className="tenue" style={{ margin: 0 }}>
          {etapa.nombre} v{version.numero} está en <strong>{r.nivel.nombre}</strong>. Decide {quien}.
        </p>
      </section>
    );
  }

  const cambiar = (campo: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [campo]: e.target.value });
  const devuelve = decision === 'observado' || decision === 'rechazado';
  const motivos = opciones?.motivos.filter(m => m.tipo === (decision === 'rechazado' ? 'rechazo' : 'correccion')) ?? [];
  const retornos = t.etapas.filter(e => e.orden <= etapa.orden && e.estado !== 'omitida');

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!decision) return setError('Elija una decisión.');
    if (modo === 'tercero') {
      if ((r.nivel.tipo_aprobador === 'rol' || !r.solicitante) && !d.enNombreDePersonaId) {
        return setError('Indique quién tomó la decisión.');
      }
      if (!d.canal) return setError('Indique por qué medio lo comunicó.');
    }
    if (devuelve && !d.motivoId && d.comentario.trim().length < 3) {
      return setError('Indique el motivo o escriba qué hay que corregir (al menos 3 caracteres).');
    }
    setEnviando(true);
    try {
      const res = await api.post<{ estado: string; siguienteNivel?: string; etapaRetorno?: string }>(
        `/trabajos/${t.codigo}/versiones/${r.versionId}/decision`, {
          decision,
          nivel: r.nivel.nivel,
          comentario: d.comentario,
          ...(devuelve ? { motivoId: d.motivoId, etapaRetornoId: d.etapaRetornoId } : {}),
          ...(modo === 'tercero' ? { canal: d.canal, enNombreDePersonaId: d.enNombreDePersonaId, ...(evidencia ? { evidenciaUuid: evidencia.uuid } : {}) } : {}),
        });
      avisar(res.siguienteNivel ? `Aprobado. Ahora pasa a ${res.siguienteNivel}.`
        : res.etapaRetorno ? `Devuelto para corregir desde ${res.etapaRetorno}.` : 'Aprobado. El trabajo sigue su curso.');
      alCambiar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="tarjeta panel-revision" id="revision">
      <div>
        <h2 style={{ margin: 0 }}><Icono nombre="aprobar" />{r.nivel.nombre}</h2>
        <p className="tenue" style={{ margin: '.2rem 0 0' }}>
          {etapa.nombre} · versión {version.numero}{version.autor ? ` · enviada por ${version.autor}` : ''}. Decide {quien}.
        </p>
      </div>

      {version.archivos.length > 0 && (
        <div className="campo">
          <span className="campo-etiqueta">Lo que se revisa</span>
          <ListaArchivos archivos={version.archivos} puedeDescargar={t.permisos.descargar} />
        </div>
      )}

      {r.puedeDecidir && r.puedeRegistrar && (
        <div className="pestanas" style={{ alignSelf: 'flex-start' }}>
          <button type="button" className={modo === 'propia' ? 'activa' : ''} onClick={() => setModo('propia')}>Decido yo</button>
          <button type="button" className={modo === 'tercero' ? 'activa' : ''} onClick={() => setModo('tercero')}>Registrar la decisión de otra persona</button>
        </div>
      )}
      {modo === 'propia' && r.porDelegacionDe && <p className="aviso">Decide por delegación de {r.porDelegacionDe}. Quedará anotado así.</p>}
      {modo === 'tercero' && (
        <p className="aviso aviso-alerta">
          Registra lo que la otra persona decidió. Quedará a su nombre, con el canal por el que lo comunicó y con usted como quien lo registró.
        </p>
      )}

      <form onSubmit={enviar} className="pila" style={{ gap: '.75rem' }}>
        {error && <p className="aviso aviso-error">{error}</p>}
        <div className="fila decisiones" role="radiogroup" aria-label="Decisión">
          {OPCIONES.map(o => (
            <label key={o.valor} className={`opcion opcion-alta opcion-${o.valor}`}>
              <input type="radio" name="decision" checked={decision === o.valor}
                onChange={() => { setDecision(o.valor); setD(prev => ({ ...prev, motivoId: '' })); setError(''); }} />
              <span><strong>{o.texto}</strong><span className="tenue" style={{ display: 'block', fontSize: '.8rem', fontWeight: 400 }}>{o.ayuda}</span></span>
            </label>
          ))}
        </div>

        {modo === 'tercero' && (
          <div className="fila">
            {r.nivel.tipo_aprobador === 'rol' || !r.solicitante ? (
              <Campo etiqueta={r.nivel.tipo_aprobador === 'rol' ? 'Quién decidió' : 'Quién dio la conformidad'} obligatorio>
                <select value={d.enNombreDePersonaId} onChange={cambiar('enNombreDePersonaId')}>
                  <option value="">Elija</option>
                  {r.aprobadores.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </Campo>
            ) : (
              <Campo etiqueta="Quién dio la conformidad">
                <input value={r.solicitante ?? 'El solicitante'} disabled />
              </Campo>
            )}
            <Campo etiqueta="¿Por dónde lo comunicó?" obligatorio>
              <select value={d.canal} onChange={cambiar('canal')}>
                <option value="">Elija</option>
                {Object.entries(opciones?.canalesDecision ?? {}).map(([k, v]) => <option key={k} value={k}>{mayuscula(v)}</option>)}
              </select>
            </Campo>
          </div>
        )}

        {modo === 'tercero' && t.permisos.subir && (
          <ZonaArchivos unico destino={{ tipo: 'evidencia', trabajo: t.codigo, versionId: r.versionId }} archivos={evidencia ? [evidencia] : []}
            alCambiar={() => {}} alSubir={setEvidencia} alQuitar={() => setEvidencia(null)} puedeQuitar={() => true} puedeDescargar={false}
            titulo="Evidencia (recomendado)" ayuda="La captura del WhatsApp, el audio o el correo donde lo dijo. Imagen, PDF o audio, hasta 50 MB." />
        )}

        {devuelve && (
          <div className="fila">
            <Campo etiqueta="Motivo">
              <select value={d.motivoId} onChange={cambiar('motivoId')}>
                <option value="">Otro (escríbalo abajo)</option>
                {motivos.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}
              </select>
            </Campo>
            {retornos.length > 1 && (
              <Campo etiqueta="Se rehace desde" ayuda="Las etapas siguientes generan versión nueva; nada se borra.">
                <select value={d.etapaRetornoId} onChange={cambiar('etapaRetornoId')}>
                  {retornos.map(e => <option key={e.id} value={e.id}>{e.nombre}{e.id === etapa.id ? ' (esta misma)' : ''}</option>)}
                </select>
              </Campo>
            )}
          </div>
        )}

        {decision && (
          <Campo etiqueta={devuelve ? 'Qué hay que corregir' : 'Comentario (opcional)'} obligatorio={devuelve && !d.motivoId}>
            <textarea rows={3} value={d.comentario} onChange={cambiar('comentario')} maxLength={2000} />
          </Campo>
        )}

        <div className="acciones">
          <button className={`boton ${decision === 'rechazado' ? 'boton-peligro' : ''}`} disabled={enviando || !decision}>
            {enviando ? 'Registrando…' : modo === 'tercero' ? 'Registrar decisión' : decision ? OPCIONES.find(o => o.valor === decision)!.texto : 'Elija una decisión'}
          </button>
        </div>
      </form>
    </section>
  );
}
