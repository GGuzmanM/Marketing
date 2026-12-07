import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { verFechaHora } from '../services/formato';
import { Campo, EstadoEtiqueta } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Pasos } from '../components/Pasos';

interface Consulta {
  codigo: string;
  titulo: string | null;
  estado: string;
  estadoNombre: string;
  atiende: string | null;
  mensaje: string | null;
  resultado: string | null;
  puedeValidar: boolean;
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
  const [codigo, setCodigo] = useState(params.get('codigo') ?? '');
  const [resultado, setResultado] = useState<Consulta | null>(null);
  const [error, setError] = useState('');

  const buscar = async (valor: string) => {
    setError('');
    setResultado(null);
    try {
      setResultado(await api.get<Consulta>(`/publico/solicitudes/${encodeURIComponent(valor.trim())}`));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    const inicial = params.get('codigo');
    if (inicial) buscar(inicial);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setParams({ codigo: codigo.trim() });
    buscar(codigo);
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
          <button className="boton" disabled={!codigo.trim()}><Icono nombre="buscar" tamano={16} />Buscar</button>
        </form>
        {error && <p className="aviso aviso-error">{error}</p>}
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
            {resultado.mensaje && (
              <p className="aviso aviso-alerta">
                <strong>Marketing necesita más información:</strong> {resultado.mensaje}
                <br />Responda a Marketing por el medio habitual (correo, anexo o WhatsApp) indicando su código.
              </p>
            )}
            {resultado.puedeValidar && clave && (
              <FormularioValidacion codigo={resultado.codigo} clave={clave} alTerminar={() => buscar(resultado.codigo)} />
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

function FormularioValidacion({ codigo, clave, alTerminar }: { codigo: string; clave: string; alTerminar: () => void }) {
  const [respuesta, setRespuesta] = useState('');
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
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
      {error && <p className="aviso aviso-error">{error}</p>}
      {Object.entries(RESULTADOS).filter(([k]) => k !== 'sin_respuesta').map(([valor, texto]) => (
        <label key={valor} className="opcion">
          <input type="radio" name="respuesta" value={valor} checked={respuesta === valor} onChange={() => setRespuesta(valor)} />
          {valor === 'no_conforme' ? 'No conforme: hay que corregirlo' : texto}
        </label>
      ))}
      <Campo etiqueta={respuesta && respuesta !== 'conforme' ? 'Qué hay que corregir o mejorar' : 'Comentario (opcional)'}
        obligatorio={!!respuesta && respuesta !== 'conforme'}>
        <textarea rows={3} value={comentario} onChange={e => setComentario(e.target.value)} maxLength={2000} />
      </Campo>
      <div className="acciones">
        <button className="boton" disabled={!respuesta || enviando}>{enviando ? 'Enviando…' : 'Enviar respuesta'}</button>
      </div>
    </form>
  );
}
