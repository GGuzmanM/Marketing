import { useState, type FormEvent } from 'react';
import { api, type Catalogos, type TicketDetalle } from '../services/api';
import { PRIORIDADES } from '../services/formato';
import { Campo } from './Campo';
import { useAvisos } from './Avisos';
import { useDialogo } from './Dialogo';

type CampoAccion =
  | 'areaDestinoId' | 'asignadoPersonaId' | 'prioridad' | 'motivoUrgencia' | 'plazoAcordado' | 'confidencial'
  | 'motivo' | 'codigoOriginal' | 'resultado' | 'canal';

interface DefAccion {
  texto: string;
  estilo?: 'principal' | 'peligro';
  campos: CampoAccion[];
  /** Etiqueta del campo "motivo" y si es obligatorio. */
  motivo?: { etiqueta: string; obligatorio?: boolean };
  ayuda?: string;
  /** Mensaje de confirmación al terminar. */
  hecho: string;
}

const ACCIONES: Record<string, DefAccion> = {
  aprobar: { hecho: 'Solicitud aprobada.', texto: 'Aprobar', estilo: 'principal', campos: ['areaDestinoId', 'asignadoPersonaId', 'motivo'], motivo: { etiqueta: 'Nota (opcional)' } },
  asignar: { hecho: 'Cambios guardados.', texto: 'Asignar / editar', campos: ['areaDestinoId', 'asignadoPersonaId', 'prioridad', 'motivoUrgencia', 'plazoAcordado', 'confidencial'] },
  iniciar: { hecho: 'Producción iniciada.', texto: 'Iniciar producción', estilo: 'principal', campos: ['motivo'], motivo: { etiqueta: 'Nota (opcional)' } },
  entregar: { hecho: 'Entregada para validación.', texto: 'Entregar para validación', estilo: 'principal', campos: ['motivo'], motivo: { etiqueta: 'Nota (opcional)' },
    ayuda: 'El solicitante podrá dar su conformidad desde su enlace, o usted la registra cuando responda.' },
  validar: { hecho: 'Respuesta registrada.', texto: 'Registrar respuesta del solicitante', estilo: 'principal', campos: ['resultado', 'canal', 'motivo'],
    motivo: { etiqueta: 'Lo que dijo el solicitante' } },
  pedir_info: { hecho: 'Se pidió la información al solicitante.', texto: 'Pedir información', campos: ['motivo'], motivo: { etiqueta: 'Qué información falta', obligatorio: true },
    ayuda: 'El solicitante verá este mensaje al consultar su código.' },
  retomar: { hecho: 'La solicitud volvió a la cola de aprobación.', texto: 'Ya llegó la información', campos: ['motivo'], motivo: { etiqueta: 'Qué respondió (opcional)' } },
  duplicado: { hecho: 'Marcada como duplicada.', texto: 'Marcar como duplicada', campos: ['codigoOriginal'] },
  cerrar_sin_respuesta: { hecho: 'Solicitud cerrada sin respuesta.', texto: 'Cerrar sin respuesta', campos: ['motivo'], motivo: { etiqueta: 'Nota (opcional)' },
    ayuda: 'Use esto cuando el solicitante no respondió en el plazo acordado.' },
  rechazar: { hecho: 'Solicitud rechazada.', texto: 'Rechazar', estilo: 'peligro', campos: ['motivo'], motivo: { etiqueta: 'Motivo del rechazo', obligatorio: true } },
  cancelar: { hecho: 'Solicitud cancelada.', texto: 'Cancelar solicitud', estilo: 'peligro', campos: ['motivo'], motivo: { etiqueta: 'Motivo de la cancelación', obligatorio: true } },
};

const CANALES: Record<string, string> = {
  whatsapp: 'WhatsApp', llamada: 'Llamada', correo: 'Correo', presencial: 'En persona', reunion: 'Reunión',
};

/** Botones según lo que la persona puede hacer con la solicitud en su estado actual (lo decide el servidor). */
export function AccionesTicket({ t, catalogos, alCambiar }: { t: TicketDetalle; catalogos: Catalogos | null; alCambiar: () => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const disponibles = Object.keys(ACCIONES).filter(a => t.acciones.includes(a));

  if (!disponibles.length) return null;
  return (
    <section className="tarjeta panel-acciones">
      <h2 style={{ margin: 0 }}>¿Qué sigue?</h2>
      <div className="botonera">
        {disponibles.map(a => (
          <button key={a} type="button"
            className={`boton boton-chico ${ACCIONES[a].estilo === 'principal' ? '' : ACCIONES[a].estilo === 'peligro' ? 'boton-peligro' : 'boton-secundario'}`}
            aria-pressed={abierta === a} onClick={() => setAbierta(abierta === a ? null : a)}>
            {ACCIONES[a].texto}
          </button>
        ))}
      </div>
      {abierta && disponibles.includes(abierta) && (
        <FormularioAccion key={abierta} accion={abierta} t={t} catalogos={catalogos}
          alCerrar={() => setAbierta(null)} alTerminar={() => { setAbierta(null); alCambiar(); }} />
      )}
    </section>
  );
}

function FormularioAccion({ accion, t, catalogos, alCerrar, alTerminar }: {
  accion: string; t: TicketDetalle; catalogos: Catalogos | null; alCerrar: () => void; alTerminar: () => void;
}) {
  const def = ACCIONES[accion];
  const [d, setD] = useState({
    areaDestinoId: t.area_destino_id ? String(t.area_destino_id) : '',
    asignadoPersonaId: t.asignado_persona_id ? String(t.asignado_persona_id) : '',
    prioridad: t.prioridad,
    motivoUrgencia: t.motivo_urgencia ?? '',
    plazoAcordado: t.plazo_acordado?.slice(0, 10) ?? '',
    confidencial: t.confidencial,
    motivo: '',
    codigoOriginal: '',
    resultado: '',
    canal: '',
  });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const avisar = useAvisos();
  const { confirmar } = useDialogo();
  const cambiar = (campo: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [campo]: e.target.value });
  const tiene = (c: CampoAccion) => def.campos.includes(c);
  const areasMkt = catalogos?.areas.filter(a => a.es_marketing) ?? [];

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (accion === 'aprobar' && !d.areaDestinoId) return setError('Indique qué área atenderá la solicitud.');
    if (tiene('motivoUrgencia') && d.prioridad === 'urgente' && !d.motivoUrgencia.trim()) return setError('Indique por qué es urgente.');
    if (tiene('codigoOriginal') && !/^TK-\d{4}-\d{5}$/i.test(d.codigoOriginal.trim())) {
      return setError('Ingrese el código original con el formato TK-2026-00001.');
    }
    if (tiene('resultado') && !d.resultado) return setError('Indique el resultado de la validación.');
    if (tiene('canal') && !d.canal) return setError('Indique por qué medio respondió el solicitante.');
    const motivoObligatorio = def.motivo?.obligatorio || (accion === 'validar' && !!d.resultado && d.resultado !== 'conforme');
    if (motivoObligatorio && d.motivo.trim().length < 3) return setError('Escriba el motivo o detalle (al menos 3 caracteres).');

    if (['rechazar', 'cancelar', 'cerrar_sin_respuesta', 'duplicado'].includes(accion)) {
      const ok = await confirmar({
        titulo: `Confirmar: ${def.texto}`,
        texto: `La solicitud ${t.codigo} quedará cerrada con esta acción.`,
        aceptar: def.texto,
        peligro: def.estilo === 'peligro',
      });
      if (!ok) return;
    }

    setEnviando(true);
    const cuerpo: Record<string, unknown> = {};
    for (const c of def.campos) {
      if (c === 'confidencial') cuerpo[c] = d.confidencial;
      else if (c === 'motivoUrgencia' && d.prioridad !== 'urgente') continue;
      else cuerpo[c] = d[c] === '' ? null : d[c];
    }
    try {
      await api.post(`/tickets/${t.codigo}/acciones/${accion}`, cuerpo);
      avisar(def.hecho);
      alTerminar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="formulario-accion entrar" onSubmit={enviar}>
      <strong>{def.texto}</strong>
      {def.ayuda && <p className="tenue" style={{ margin: 0 }}>{def.ayuda}</p>}
      {error && <p className="aviso aviso-error">{error}</p>}
      <div className="fila">
        {tiene('areaDestinoId') && (
          <Campo etiqueta="Área que lo atiende" obligatorio={accion === 'aprobar'}>
            <select value={d.areaDestinoId} onChange={cambiar('areaDestinoId')}>
              <option value="">Elija</option>
              {areasMkt.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </Campo>
        )}
        {tiene('asignadoPersonaId') && (
          <Campo etiqueta="Responsable">
            <select value={d.asignadoPersonaId} onChange={cambiar('asignadoPersonaId')}>
              <option value="">Sin asignar</option>
              {catalogos?.responsables?.map(p => <option key={p.id} value={p.id}>{p.nombre} · {p.area}</option>)}
            </select>
          </Campo>
        )}
        {tiene('prioridad') && (
          <Campo etiqueta="Prioridad">
            <select value={d.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
        )}
        {tiene('motivoUrgencia') && d.prioridad === 'urgente' && (
          <Campo etiqueta="¿Por qué es urgente?" obligatorio>
            <input value={d.motivoUrgencia} onChange={cambiar('motivoUrgencia')} maxLength={500} />
          </Campo>
        )}
        {tiene('plazoAcordado') && (
          <Campo etiqueta="Plazo acordado">
            <input type="date" value={d.plazoAcordado} onChange={cambiar('plazoAcordado')} />
          </Campo>
        )}
        {tiene('codigoOriginal') && (
          <Campo etiqueta="Código de la solicitud original" obligatorio>
            <input placeholder="TK-2026-00001" value={d.codigoOriginal} onChange={e => setD({ ...d, codigoOriginal: e.target.value.toUpperCase() })} />
          </Campo>
        )}
        {tiene('resultado') && (
          <Campo etiqueta="Respuesta" obligatorio>
            <select value={d.resultado} onChange={cambiar('resultado')}>
              <option value="">Elija</option>
              <option value="conforme">Conforme</option>
              <option value="con_observaciones">Conforme con observaciones</option>
              <option value="no_conforme">No conforme (vuelve a producción)</option>
            </select>
          </Campo>
        )}
        {tiene('canal') && (
          <Campo etiqueta="¿Por dónde respondió?" obligatorio>
            <select value={d.canal} onChange={cambiar('canal')}>
              <option value="">Elija</option>
              {Object.entries(CANALES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
        )}
      </div>
      {tiene('confidencial') && (
        <label className="check">
          <input type="checkbox" checked={d.confidencial} onChange={e => setD({ ...d, confidencial: e.target.checked })} />
          Confidencial (solo la ven quienes tienen permiso y la persona responsable)
        </label>
      )}
      {tiene('motivo') && def.motivo && (
        <Campo etiqueta={accion === 'validar' && d.resultado && d.resultado !== 'conforme' ? 'Observaciones del solicitante' : def.motivo.etiqueta}
          obligatorio={def.motivo.obligatorio || (accion === 'validar' && !!d.resultado && d.resultado !== 'conforme')}>
          <textarea rows={3} value={d.motivo} onChange={cambiar('motivo')} maxLength={2000} />
        </Campo>
      )}
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>Volver</button>
        <button className={`boton ${def.estilo === 'peligro' ? 'boton-peligro' : ''}`} disabled={enviando}>
          {enviando ? 'Guardando…' : def.texto}
        </button>
      </div>
    </form>
  );
}
