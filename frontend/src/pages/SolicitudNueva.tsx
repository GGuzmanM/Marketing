import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorApi, type Catalogos } from '../services/api';
import { subirAdjuntosSolicitante } from '../services/subidas';
import { AdjuntosSolicitante } from '../components/AdjuntosSolicitante';
import { Campo } from '../components/Campo';
import { Icono } from '../components/Icono';

const VACIO = {
  solicitanteNombre: '', areaId: '', sedeId: '', contacto: '', titulo: '', descripcion: '',
  tipoPiezaId: '', prioridad: 'normal', motivoUrgencia: '', fechaDeseada: '', sitioWeb: '',
};

const GRUPOS: Record<string, string> = {
  digital: 'Digital', impreso: 'Impreso', presentacion: 'Presentación', formato_area: 'Formatos para áreas', video: 'Video',
};

/** Formulario para las áreas (red interna, sin iniciar sesión). */
export function SolicitudNueva() {
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [datos, setDatos] = useState(VACIO);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [clave, setClave] = useState('');
  const [direccion, setDireccion] = useState('');
  const [adjuntos, setAdjuntos] = useState<File[]>([]);
  /** Qué pasó con los adjuntos al enviar: cuántos llegaron y cuáles no */
  const [envioAdjuntos, setEnvioAdjuntos] = useState<{ enviados: number; fallidos: string[] } | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    api.get<Catalogos>('/publico/catalogos').then(setCatalogos).catch(e => setError(e.message));
  }, []);

  const esRecepcion = catalogos?.areas.find(a => String(a.id) === datos.areaId)?.codigo === 'REC';
  const hoy = new Date().toISOString().slice(0, 10);
  const piezasPorGrupo = useMemo(() => {
    const g = new Map<string, Catalogos['tiposPieza']>();
    catalogos?.tiposPieza.forEach(t => g.set(t.grupo, [...(g.get(t.grupo) ?? []), t]));
    return [...g.entries()];
  }, [catalogos]);

  const cambiar = (campo: keyof typeof VACIO) => (e: { target: { value: string } }) =>
    setDatos({ ...datos, [campo]: e.target.value });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setErrores({});
    setEnviando(true);
    try {
      const r = await api.post<{ codigo: string; clave: string; direccion: string | null }>('/publico/solicitudes', {
        ...datos,
        sedeId: esRecepcion ? datos.sedeId : '',
        motivoUrgencia: datos.prioridad === 'urgente' ? datos.motivoUrgencia : '',
      });
      // La solicitud ya quedó registrada; las imágenes se le adjuntan enseguida con su enlace personal
      if (adjuntos.length) {
        const fallidos = await subirAdjuntosSolicitante(r.codigo, r.clave, adjuntos);
        setEnvioAdjuntos({ enviados: adjuntos.length - fallidos.length, fallidos: fallidos.map(f => `${f.archivo.name}: ${f.motivo}`) });
      }
      setCodigo(r.codigo);
      setClave(r.clave);
      setDireccion(r.direccion ?? '');
    } catch (err) {
      const ea = err as ErrorApi;
      if (ea.campos) setErrores(Object.fromEntries(ea.campos.map(c => [c.campo, c.mensaje])));
      setError(ea.message);
    } finally {
      setEnviando(false);
    }
  };

  if (codigo) {
    const ruta = `/consultar?codigo=${codigo}&clave=${encodeURIComponent(clave)}`;
    // El enlace que se guarda o comparte usa la dirección de red, no "localhost"
    const enlace = `${direccion || location.origin}${ruta}`;
    const copiar = async () => {
      try { await navigator.clipboard.writeText(enlace); setCopiado(true); } catch { setCopiado(false); }
    };
    return (
      <div className="centrado">
        <div className="tarjeta tarjeta-angosta entrar" style={{ maxWidth: 480 }}>
          <span className="punto punto-turquesa" style={{ width: 44, height: 44, borderRadius: '50%', alignSelf: 'center' }}><Icono nombre="check" tamano={24} /></span>
          <h1 style={{ textAlign: 'center' }}>Solicitud enviada</h1>
          <p>Guarde este código para consultar cómo va su pedido:</p>
          <p className="codigo-grande">{codigo}</p>
          <p className="tenue">Marketing revisará la solicitud y le avisará si necesita más información.</p>
          {envioAdjuntos && envioAdjuntos.enviados > 0 && (
            <p className="aviso aviso-ok">
              {envioAdjuntos.enviados === 1 ? 'Se adjuntó su archivo de referencia.' : `Se adjuntaron sus ${envioAdjuntos.enviados} archivos de referencia.`}
            </p>
          )}
          {envioAdjuntos && envioAdjuntos.fallidos.length > 0 && (
            <div className="aviso aviso-alerta">
              <strong>La solicitud se envió, pero no se pudo adjuntar:</strong>
              <ul className="lista-simple">{envioAdjuntos.fallidos.map(f => <li key={f}>{f}</li>)}</ul>
              Envíelo a Marketing por el medio habitual indicando su código.
            </div>
          )}
          <div className="aviso">
            <strong>Guarde también este enlace personal.</strong> Con él verá el avance y, cuando le entreguen el trabajo,
            podrá dar su conformidad. No lo comparta.
            <input className="enlace-copia" readOnly value={enlace} onFocus={e => e.target.select()} />
            <button type="button" className="boton-texto" onClick={copiar}>{copiado ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
          </div>
          <div className="acciones">
            <a className="boton" href={ruta}>Ver estado</a>
            <button className="boton boton-secundario" onClick={() => { setDatos(VACIO); setCodigo(''); setClave(''); setCopiado(false); setAdjuntos([]); setEnvioAdjuntos(null); }}>Enviar otra</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pagina pagina-publica">
      <header className="encabezado-publico">
        <img src="/icon-192.png" alt="" width={36} height={36} />
        <div>
          <h1>Solicitud a Marketing</h1>
          <p className="tenue">Cuéntenos qué necesita. Le daremos un código para seguir el pedido.</p>
        </div>
        <Link to="/consultar" className="enlace-derecha">Consultar una solicitud</Link>
      </header>

      <form className="tarjeta" onSubmit={enviar} noValidate>
        {error && <p className="aviso aviso-error">{error}</p>}

        {/* Campo trampa para programas automáticos: las personas no lo ven */}
        <input className="trampa" name="sitioWeb" tabIndex={-1} autoComplete="off" aria-hidden="true"
          value={datos.sitioWeb} onChange={cambiar('sitioWeb')} />

        <fieldset>
          <legend>Quién lo pide</legend>
          <div className="fila">
            <Campo etiqueta="Su nombre" obligatorio error={errores.solicitanteNombre}>
              <input value={datos.solicitanteNombre} onChange={cambiar('solicitanteNombre')} maxLength={120} />
            </Campo>
            <Campo etiqueta="Área" obligatorio error={errores.areaId}>
              <select value={datos.areaId} onChange={cambiar('areaId')}>
                <option value="">Elija su área</option>
                {catalogos?.areas.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
            </Campo>
          </div>
          <div className="fila">
            {esRecepcion && (
              <Campo etiqueta="Sede" obligatorio error={errores.sedeId}>
                <select value={datos.sedeId} onChange={cambiar('sedeId')}>
                  <option value="">Elija la sede</option>
                  {catalogos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              </Campo>
            )}
            <Campo etiqueta="Anexo o correo" ayuda="Opcional, para coordinar con usted." error={errores.contacto}>
              <input value={datos.contacto} onChange={cambiar('contacto')} maxLength={120} />
            </Campo>
          </div>
        </fieldset>

        <fieldset>
          <legend>Qué necesita</legend>
          <Campo etiqueta="Título" obligatorio ayuda="Ejemplo: Afiche de horario para la sede Lince." error={errores.titulo}>
            <input value={datos.titulo} onChange={cambiar('titulo')} maxLength={150} />
          </Campo>
          <Campo etiqueta="Descripción" obligatorio ayuda="Para qué es, qué debe decir, medidas o formato si los conoce." error={errores.descripcion}>
            <textarea rows={5} value={datos.descripcion} onChange={cambiar('descripcion')} maxLength={5000} />
          </Campo>
          <AdjuntosSolicitante titulo="Imagen de referencia (opcional)" archivos={adjuntos} alCambiar={setAdjuntos} deshabilitado={enviando}
            ayuda="Un ejemplo, un boceto o una foto que ayude a entender lo que necesita." />
          <div className="fila">
            <Campo etiqueta="Tipo de pieza" ayuda="Si no sabe, déjelo en blanco." error={errores.tipoPiezaId}>
              <select value={datos.tipoPiezaId} onChange={cambiar('tipoPiezaId')}>
                <option value="">No estoy seguro</option>
                {piezasPorGrupo.map(([grupo, tipos]) => (
                  <optgroup key={grupo} label={GRUPOS[grupo] ?? grupo}>
                    {tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </optgroup>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="¿Para cuándo lo necesita?" error={errores.fechaDeseada}>
              <input type="date" min={hoy} value={datos.fechaDeseada} onChange={cambiar('fechaDeseada')} />
            </Campo>
          </div>
          <div className="fila">
            <Campo etiqueta="Prioridad" error={errores.prioridad}>
              <select value={datos.prioridad} onChange={cambiar('prioridad')}>
                <option value="baja">Baja</option>
                <option value="normal">Normal</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </Campo>
            {datos.prioridad === 'urgente' && (
              <Campo etiqueta="¿Por qué es urgente?" obligatorio error={errores.motivoUrgencia}>
                <input value={datos.motivoUrgencia} onChange={cambiar('motivoUrgencia')} maxLength={500} />
              </Campo>
            )}
          </div>
        </fieldset>

        <div className="acciones">
          <button className="boton" disabled={enviando || !catalogos}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</button>
        </div>
      </form>
      <p className="pie-publico tenue">Si trabaja en Marketing, <Link to="/ingresar">ingrese aquí</Link>.</p>
    </div>
  );
}
