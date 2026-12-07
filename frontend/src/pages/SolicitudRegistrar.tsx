import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorApi, type Catalogos } from '../services/api';
import { PRIORIDADES } from '../services/formato';
import { Campo } from '../components/Campo';
import { Icono } from '../components/Icono';

const VACIO = {
  origen: 'verbal', solicitanteNombre: '', areaId: '', sedeId: '', contacto: '', titulo: '', descripcion: '',
  tipoPiezaId: '', prioridad: 'normal', motivoUrgencia: '', fechaDeseada: '', areaDestinoId: '',
};

/** Marketing registra un pedido verbal (por ejemplo, de Gerencia) o uno interno entre Diseño y Audiovisual. */
export function SolicitudRegistrar() {
  const navegar = useNavigate();
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [datos, setDatos] = useState(VACIO);
  const [confidencial, setConfidencial] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api.get<Catalogos>('/catalogos').then(setCatalogos).catch(e => setError(e.message));
  }, []);

  const cambiar = (campo: keyof typeof VACIO) => (e: { target: { value: string } }) => setDatos({ ...datos, [campo]: e.target.value });
  const interno = datos.origen === 'interno_marketing';
  const areas = catalogos?.areas.filter(a => (interno ? ['MKT_DIS', 'MKT_AV'].includes(a.codigo) : true)) ?? [];
  const esRecepcion = catalogos?.areas.find(a => String(a.id) === datos.areaId)?.codigo === 'REC';

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setErrores({});
    setEnviando(true);
    try {
      const r = await api.post<{ codigo: string }>('/tickets', {
        ...datos, confidencial,
        sedeId: esRecepcion ? datos.sedeId : '',
        motivoUrgencia: datos.prioridad === 'urgente' ? datos.motivoUrgencia : '',
      });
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
      <form className="tarjeta" onSubmit={enviar} noValidate>
        {error && <p className="aviso aviso-error">{error}</p>}
        <fieldset>
          <legend>Origen</legend>
          <div className="fila">
            <Campo etiqueta="Tipo de pedido" obligatorio>
              <select value={datos.origen} onChange={e => setDatos({ ...datos, origen: e.target.value, areaId: '' })}>
                <option value="verbal">Verbal (reunión, llamada, WhatsApp)</option>
                <option value="interno_marketing">Interno entre Diseño y Audiovisual</option>
              </select>
            </Campo>
            <Campo etiqueta="Quién lo pide" obligatorio error={errores.solicitanteNombre}>
              <input value={datos.solicitanteNombre} onChange={cambiar('solicitanteNombre')} maxLength={120} />
            </Campo>
            <Campo etiqueta="Área que lo pide" obligatorio error={errores.areaId}>
              <select value={datos.areaId} onChange={cambiar('areaId')}>
                <option value="">Elija</option>
                {areas.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
            </Campo>
            {esRecepcion && (
              <Campo etiqueta="Sede" obligatorio error={errores.sedeId}>
                <select value={datos.sedeId} onChange={cambiar('sedeId')}>
                  <option value="">Elija la sede</option>
                  {catalogos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              </Campo>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Pedido</legend>
          <Campo etiqueta="Título" obligatorio error={errores.titulo}>
            <input value={datos.titulo} onChange={cambiar('titulo')} maxLength={150} />
          </Campo>
          <Campo etiqueta="Descripción" obligatorio error={errores.descripcion}>
            <textarea rows={5} value={datos.descripcion} onChange={cambiar('descripcion')} maxLength={5000} />
          </Campo>
          <div className="fila">
            <Campo etiqueta="Tipo de pieza">
              <select value={datos.tipoPiezaId} onChange={cambiar('tipoPiezaId')}>
                <option value="">Sin definir</option>
                {catalogos?.tiposPieza.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Para cuándo" error={errores.fechaDeseada}>
              <input type="date" value={datos.fechaDeseada} onChange={cambiar('fechaDeseada')} />
            </Campo>
            <Campo etiqueta="Área que lo atiende">
              <select value={datos.areaDestinoId} onChange={cambiar('areaDestinoId')}>
                <option value="">Por definir</option>
                {catalogos?.areas.filter(a => a.es_marketing).map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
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
                <input value={datos.motivoUrgencia} onChange={cambiar('motivoUrgencia')} maxLength={500} />
              </Campo>
            )}
          </div>
          <label className="check">
            <input type="checkbox" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />
            Confidencial
          </label>
        </fieldset>
        <div className="acciones">
          <button className="boton" disabled={enviando || !catalogos}>{enviando ? 'Guardando…' : 'Registrar'}</button>
        </div>
      </form>
    </div>
  );
}
