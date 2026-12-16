import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, esAborto, ErrorApi, type Catalogos } from '../services/api';
import { GRUPOS_PIEZA, PRIORIDADES, hoyISO } from '../services/formato';
import { Campo, Esqueleto } from '../components/Campo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';

const VACIO = {
  origen: 'verbal', solicitanteNombre: '', areaId: '', sedeId: '', contacto: '', titulo: '', descripcion: '',
  tipoPiezaId: '', prioridad: 'normal', motivoUrgencia: '', fechaDeseada: '', areaDestinoId: '',
};

/** Marketing registra un pedido verbal (por ejemplo, de Gerencia) o uno interno entre Diseño y Audiovisual. */
export function SolicitudRegistrar() {
  const navegar = useNavigate();
  const avisar = useAvisos();
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [datos, setDatos] = useState(VACIO);
  const [confidencial, setConfidencial] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal)
      .then(setCatalogos)
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    return () => ctrl.abort();
  }, []);

  const cambiar = (campo: keyof typeof VACIO) => (e: { target: { value: string } }) => {
    setDatos(d => ({ ...d, [campo]: e.target.value }));
    if (errores[campo]) setErrores(prev => { const copia = { ...prev }; delete copia[campo]; return copia; });
  };

  const interno = datos.origen === 'interno_marketing';
  const areas = catalogos?.areas.filter(a => (interno ? ['MKT_DIS', 'MKT_AV'].includes(a.codigo) : true)) ?? [];
  const esRecepcion = catalogos?.areas.find(a => String(a.id) === datos.areaId)?.codigo === 'REC';
  const hoy = hoyISO();

  const piezasPorGrupo = useMemo(() => {
    const g = new Map<string, Catalogos['tiposPieza']>();
    catalogos?.tiposPieza.forEach(t => g.set(t.grupo, [...(g.get(t.grupo) ?? []), t]));
    return [...g.entries()];
  }, [catalogos]);

  const validar = () => {
    const e: Record<string, string> = {};
    if (datos.solicitanteNombre.trim().length < 3) e.solicitanteNombre = 'Escriba quién hace el pedido (mínimo 3 caracteres).';
    if (!datos.areaId) e.areaId = 'Elija el área que lo pide.';
    if (esRecepcion && !datos.sedeId) e.sedeId = 'Recepción debe indicar la sede.';
    if (datos.titulo.trim().length < 5) e.titulo = 'El título debe tener al menos 5 caracteres.';
    if (datos.descripcion.trim().length < 10) e.descripcion = 'Describa el pedido (al menos 10 caracteres).';
    if (datos.prioridad === 'urgente' && !datos.motivoUrgencia.trim()) e.motivoUrgencia = 'Indique por qué es urgente.';
    if (datos.fechaDeseada && datos.fechaDeseada < hoy) e.fechaDeseada = 'La fecha no puede ser anterior a hoy.';
    return e;
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const locales = validar();
    if (Object.keys(locales).length) {
      setErrores(locales);
      setError('Revise los campos señalados antes de guardar.');
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      const r = await api.post<{ codigo: string }>('/tickets', {
        ...datos, confidencial,
        sedeId: esRecepcion ? datos.sedeId : '',
        motivoUrgencia: datos.prioridad === 'urgente' ? datos.motivoUrgencia : '',
      });
      avisar(`Pedido ${r.codigo} registrado.`);
      navegar(`/solicitudes/${r.codigo}`);
    } catch (err) {
      const ea = err as ErrorApi;
      if (ea.campos) setErrores(Object.fromEntries(ea.campos.map(c => [c.campo, c.mensaje])));
      setError(ea.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="pagina">
      <Link to="/solicitudes" className="volver"><Icono nombre="atras" tamano={16} />Solicitudes</Link>
      <h1>Registrar pedido</h1>
      {!catalogos ? (
        <div className="tarjeta">{error ? <p className="aviso aviso-error">{error}</p> : <Esqueleto lineas={6} />}</div>
      ) : (
        <form className="tarjeta" onSubmit={enviar} noValidate>
          {error && <p className="aviso aviso-error" role="alert">{error}</p>}
          <fieldset>
            <legend>Origen</legend>
            <div className="fila">
              <Campo etiqueta="Tipo de pedido" obligatorio>
                <select value={datos.origen} onChange={e => setDatos(d => ({ ...d, origen: e.target.value, areaId: '', sedeId: '' }))}>
                  <option value="verbal">Verbal (reunión, llamada, WhatsApp)</option>
                  <option value="interno_marketing">Interno entre Diseño y Audiovisual</option>
                </select>
              </Campo>
              <Campo etiqueta="Quién lo pide" obligatorio error={errores.solicitanteNombre}>
                <input value={datos.solicitanteNombre} onChange={cambiar('solicitanteNombre')} maxLength={120} placeholder="Nombre completo" />
              </Campo>
              <Campo etiqueta="Área que lo pide" obligatorio error={errores.areaId}>
                <select value={datos.areaId} onChange={e => { setDatos(d => ({ ...d, areaId: e.target.value, sedeId: '' })); setErrores(prev => { const c = { ...prev }; delete c.areaId; delete c.sedeId; return c; }); }}>
                  <option value="">Elija</option>
                  {areas.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                </select>
              </Campo>
            </div>
            <div className="fila">
              {esRecepcion && (
                <Campo etiqueta="Sede" obligatorio error={errores.sedeId}>
                  <select value={datos.sedeId} onChange={cambiar('sedeId')}>
                    <option value="">Elija la sede</option>
                    {catalogos.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                </Campo>
              )}
              <Campo etiqueta="Anexo, correo o teléfono" ayuda="Opcional, para coordinar con quien lo pidió." error={errores.contacto}>
                <input value={datos.contacto} onChange={cambiar('contacto')} maxLength={120} placeholder="Ej. anexo 104 o correo" />
              </Campo>
            </div>
          </fieldset>
          <fieldset>
            <legend>Pedido</legend>
            <Campo etiqueta="Título" obligatorio ayuda={`${datos.titulo.trim().length}/150`} error={errores.titulo}>
              <input value={datos.titulo} onChange={cambiar('titulo')} maxLength={150} placeholder="Resumen claro del pedido" />
            </Campo>
            <Campo etiqueta="Descripción" obligatorio ayuda={`${datos.descripcion.trim().length}/5000 caracteres`} error={errores.descripcion}>
              <textarea rows={5} value={datos.descripcion} onChange={cambiar('descripcion')} maxLength={5000} placeholder="Qué necesita, mensaje principal, medidas o referencias." />
            </Campo>
            <div className="fila">
              <Campo etiqueta="Tipo de pieza">
                <select value={datos.tipoPiezaId} onChange={cambiar('tipoPiezaId')}>
                  <option value="">Sin definir</option>
                  {piezasPorGrupo.map(([grupo, tipos]) => (
                    <optgroup key={grupo} label={GRUPOS_PIEZA[grupo] ?? grupo}>
                      {tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                    </optgroup>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Para cuándo" error={errores.fechaDeseada}>
                <input type="date" min={hoy} value={datos.fechaDeseada} onChange={cambiar('fechaDeseada')} />
              </Campo>
              <Campo etiqueta="Área que lo atiende">
                <select value={datos.areaDestinoId} onChange={cambiar('areaDestinoId')}>
                  <option value="">Por definir</option>
                  {catalogos.areas.filter(a => a.es_marketing).map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                </select>
              </Campo>
            </div>
            <div className="fila">
              <Campo etiqueta="Prioridad">
                <select value={datos.prioridad} onChange={cambiar('prioridad')}>
                  {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Campo>
              {datos.prioridad === 'urgente' && (
                <Campo etiqueta="¿Por qué es urgente?" obligatorio error={errores.motivoUrgencia}>
                  <input value={datos.motivoUrgencia} onChange={cambiar('motivoUrgencia')} maxLength={500} placeholder="Motivo de la urgencia" />
                </Campo>
              )}
            </div>
            <label className="check">
              <input type="checkbox" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />
              Confidencial (solo la ven quienes tienen permiso y la persona responsable)
            </label>
          </fieldset>
          <div className="acciones">
            <Link to="/solicitudes" className="boton boton-secundario">Cancelar</Link>
            <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
