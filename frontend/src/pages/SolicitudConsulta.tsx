import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, esAborto } from '../services/api';
import { verFechaHora } from '../services/formato';
import { subirAdjuntosSolicitante } from '../services/subidas';
import { AdjuntosSolicitante } from '../components/AdjuntosSolicitante';
import { Campo, Esqueleto, EstadoEtiqueta } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Pasos } from '../components/Pasos';

interface Consulta {
  codigo: string;
  titulo: string | null;
  estado: string;
  estadoNombre: string;
  atiende: string | null;
  mensaje: string | null;
  motivoCierre: string | null;
  resultado: string | null;
  puedeValidar: boolean;
  puedeResponder: boolean;
  recibidaEn: string;
  actualizadaEn: string;
}

const RESULTADOS: Record<string, string> = {
  conforme: 'Conforme', con_observaciones: 'Conforme con observaciones', no_conforme: 'No conforme', sin_respuesta: 'Sin respuesta',
};

/** El solicitante ve cómo va su pedido con el código y, con su enlace personal, da su conformidad. */
export function SolicitudConsulta() {
  const [params, setParams] = useSearchParams();
  const clave = params.get('clave') ?? '';
  const codigoUrl = params.get('codigo') ?? '';
  const [codigo, setCodigo] = useState(codigoUrl);
  const [resultado, setResultado] = useState<Consulta | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [respondida, setRespondida] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  const buscar = useCallback(async (valor: string) => {
    const limpio = valor.trim();
    if (!limpio) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    setBuscando(true);
    try {
      const r = await api.get<Consulta>(`/publico/solicitudes/${encodeURIComponent(limpio)}`, ctrl.signal);
      if (!ctrl.signal.aborted) setResultado(r);
    } catch (e) {
      if (!esAborto(e)) {
        setResultado(null);
        setError((e as Error).message);
      }
    } finally {
      if (!ctrl.signal.aborted) setBuscando(false);
    }
  }, []);

  useEffect(() => {
    setCodigo(codigoUrl);
    setRespondida(false);
    if (codigoUrl) void buscar(codigoUrl);
    else { setResultado(null); setError(''); }
    return () => { ctrlRef.current?.abort(); };
  }, [codigoUrl, buscar]);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const limpio = codigo.trim().toUpperCase();
    // Conserva la clave personal si el usuario está refrescando el mismo código
    const mismos = limpio === codigoUrl.trim().toUpperCase();
    setRespondida(false);
    if (mismos) void buscar(limpio);
    else setParams({ codigo: limpio });
  };

  return (
    <div className="centrado">
      <div className="tarjeta tarjeta-angosta" style={{ maxWidth: 520 }}>
        <div className="encabezado-tarjeta">
          <img src="/icon-192.png" alt="" width={40} height={40} />
          <div>
            <h1>Consultar solicitud</h1>
            <p className="tenue">Marketing · Limablue</p>
          </div>
        </div>
        <form onSubmit={enviar} className="fila fila-boton">
          <Campo etiqueta="Código">
            <input placeholder="TK-2026-00001" value={codigo} onChange={e => setCodigo(e.target.value.toUpperCase())} />
          </Campo>
          <button className="boton" disabled={!codigo.trim() || buscando}>
            <Icono nombre="buscar" tamano={16} />{buscando ? 'Buscando…' : 'Buscar'}
          </button>
        </form>
        {error && <p className="aviso aviso-error" role="alert">{error}</p>}
        {buscando && !resultado && <Esqueleto lineas={4} />}
        {resultado && (
          <>
            <Pasos estado={resultado.estado} />
            <dl className="datos">
              <dt>Código</dt><dd className="codigo">{resultado.codigo}</dd>
              {resultado.titulo && (<><dt>Título</dt><dd>{resultado.titulo}</dd></>)}
              <dt>Estado</dt><dd><EstadoEtiqueta estado={resultado.estado} texto={resultado.estadoNombre} /></dd>
              {resultado.atiende && (<><dt>Lo atiende</dt><dd>{resultado.atiende}</dd></>)}
              {resultado.resultado && (<><dt>Su respuesta</dt><dd>{RESULTADOS[resultado.resultado]}</dd></>)}
              <dt>Recibida</dt><dd>{verFechaHora(resultado.recibidaEn)}</dd>
              <dt>Último cambio</dt><dd>{verFechaHora(resultado.actualizadaEn)}</dd>
            </dl>
            {resultado.motivoCierre && (
              <p className="aviso aviso-error">
                <strong>{resultado.estado === 'rechazado' ? 'Motivo del rechazo:' : 'Motivo de la cancelación:'}</strong> {resultado.motivoCierre}
              </p>
            )}
            {respondida && <p className="aviso aviso-ok">Su respuesta llegó a Marketing. Revisarán la solicitud de nuevo.</p>}
            {resultado.mensaje && (
              <p className="aviso aviso-alerta">
                <strong>Marketing necesita más información:</strong> {resultado.mensaje}
                {!(resultado.puedeResponder && clave) && (
                  <>
                    <br />Para responder aquí mismo, abra el enlace personal que recibió al enviar la solicitud.
                    También puede responder a Marketing por el medio habitual (correo, anexo o WhatsApp) indicando su código.
                  </>
                )}
              </p>
            )}
            {resultado.puedeResponder && clave && (
              <FormularioRespuesta key={`resp-${resultado.codigo}`} codigo={resultado.codigo} clave={clave}
                alTerminar={() => { setRespondida(true); void buscar(resultado.codigo); }} />
            )}
            {resultado.puedeValidar && clave && (
              <FormularioValidacion key={`val-${resultado.codigo}`} codigo={resultado.codigo} clave={clave} alTerminar={() => void buscar(resultado.codigo)} />
            )}
            {resultado.puedeValidar && !clave && (
              <p className="aviso">El trabajo está listo para su revisión. Para responder, abra el enlace personal que recibió al enviar la solicitud o avise a Marketing.</p>
            )}
          </>
        )}
        <p className="pie-tarjeta"><Link to="/solicitar">Enviar una solicitud nueva</Link></p>
      </div>
    </div>
  );
}

/** El solicitante contesta lo que Marketing le preguntó: un texto, una imagen o ambos. */
function FormularioRespuesta({ codigo, clave, alTerminar }: { codigo: string; clave: string; alTerminar: () => void }) {
  const [respuesta, setRespuesta] = useState('');
  const [adjuntos, setAdjuntos] = useState<File[]>([]);
  /** Imágenes que ya llegaron en un intento anterior (si después falló el envío del texto) */
  const [yaAdjuntados, setYaAdjuntados] = useState(0);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const hayTexto = respuesta.trim().length >= 3;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      // Primero las imágenes: si alguna no llega, la respuesta no se da por enviada y se puede reintentar
      const fallidos = await subirAdjuntosSolicitante(codigo, clave, adjuntos);
      setYaAdjuntados(n => n + adjuntos.length - fallidos.length);
      setAdjuntos(fallidos.map(f => f.archivo));
      if (fallidos.length) {
        setError(`No se pudo adjuntar ${fallidos.map(f => `"${f.archivo.name}" (${f.motivo})`).join(', ')}. Quítelo o intente de nuevo.`);
        return;
      }
      await api.post(`/publico/solicitudes/${codigo}/respuesta`, { clave, respuesta });
      alTerminar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="formulario-accion" onSubmit={enviar}>
      <h2>Responder a Marketing</h2>
      {error && <p className="aviso aviso-error" role="alert">{error}</p>}
      <Campo etiqueta="Su respuesta" ayuda={respuesta.trim().length > 0 && !hayTexto ? 'Escriba al menos 3 caracteres o adjunte un archivo.' : 'Puede escribir, adjuntar una imagen o las dos cosas.'}>
        <textarea rows={4} value={respuesta} onChange={e => setRespuesta(e.target.value)} maxLength={2000} />
      </Campo>
      <AdjuntosSolicitante titulo="Imagen o archivo (opcional)" archivos={adjuntos} alCambiar={setAdjuntos} deshabilitado={enviando} />
      {yaAdjuntados > 0 && <p className="tenue">{yaAdjuntados === 1 ? 'Ya se adjuntó un archivo.' : `Ya se adjuntaron ${yaAdjuntados} archivos.`} Falta enviar la respuesta.</p>}
      <div className="acciones">
        <button className="boton" disabled={enviando || (!hayTexto && !adjuntos.length && !yaAdjuntados)}>{enviando ? 'Enviando…' : 'Enviar respuesta'}</button>
      </div>
    </form>
  );
}

function FormularioValidacion({ codigo, clave, alTerminar }: { codigo: string; clave: string; alTerminar: () => void }) {
  const [respuesta, setRespuesta] = useState('');
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const requiereDetalle = !!respuesta && respuesta !== 'conforme';
  const faltaDetalle = requiereDetalle && comentario.trim().length < 3;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (faltaDetalle) return setError('Cuéntenos qué hay que corregir o mejorar (al menos 3 caracteres).');
    setError('');
    setEnviando(true);
    try {
      await api.post(`/publico/solicitudes/${codigo}/validacion`, { clave, resultado: respuesta, comentario });
      alTerminar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="formulario-accion" onSubmit={enviar}>
      <h2>¿Recibió lo que pidió?</h2>
      {error && <p className="aviso aviso-error" role="alert">{error}</p>}
      {Object.entries(RESULTADOS).filter(([k]) => k !== 'sin_respuesta').map(([valor, texto]) => (
        <label key={valor} className="opcion">
          <input type="radio" name="respuesta" value={valor} checked={respuesta === valor} onChange={() => { setRespuesta(valor); setError(''); }} />
          {valor === 'no_conforme' ? 'No conforme: hay que corregirlo' : texto}
        </label>
      ))}
      <Campo etiqueta={requiereDetalle ? 'Qué hay que corregir o mejorar' : 'Comentario (opcional)'}
        obligatorio={requiereDetalle}
        ayuda={faltaDetalle ? 'Escriba al menos 3 caracteres.' : undefined}>
        <textarea rows={3} value={comentario} onChange={e => setComentario(e.target.value)} maxLength={2000} />
      </Campo>
      <div className="acciones">
        <button className="boton" disabled={!respuesta || faltaDetalle || enviando}>{enviando ? 'Enviando…' : 'Enviar respuesta'}</button>
      </div>
    </form>
  );
}
