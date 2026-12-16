import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, esAborto, ErrorApi, type Catalogos, type OpcionesTrabajo, type TicketDetalle } from '../services/api';
import { GRUPOS_PIEZA, PRIORIDADES, hoyISO } from '../services/formato';
import { Campo, Esqueleto } from '../components/Campo';
import { CamposPieza } from '../components/trabajo/CamposPieza';
import { SelectorEquipo } from '../components/trabajo/SelectorEquipo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';
import { useSesion } from '../services/sesion';

const VACIO = {
  plantillaId: '', titulo: '', descripcion: '', tipoPiezaId: '', responsablePersonaId: '', prioridad: 'normal', fechaCompromiso: '',
};

/** Abre un trabajo: desde una solicitud aprobada (?ticket=TK-…) o por iniciativa de Marketing. */
export function TrabajoNuevo() {
  const navegar = useNavigate();
  const avisar = useAvisos();
  const { usuario, refrescarResumen } = useSesion();
  const [params] = useSearchParams();
  const ticketCodigo = params.get('ticket');
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [opciones, setOpciones] = useState<OpcionesTrabajo | null>(null);
  const [ticket, setTicket] = useState<TicketDetalle | null>(null);
  const [d, setD] = useState(VACIO);
  const [datos, setDatos] = useState<Record<string, string>>({});
  const [implicados, setImplicados] = useState<number[]>([]);
  const [usaIa, setUsaIa] = useState(false);
  const [confidencial, setConfidencial] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(c => {
      setCatalogos(c);
      // Quien crea suele ser quien lo hace
      if (c.responsables?.some(p => p.id === usuario?.persona_id)) setD(x => ({ ...x, responsablePersonaId: x.responsablePersonaId || String(usuario!.persona_id) }));
    }).catch(e => { if (!esAborto(e)) setError(e.message); });
    api.getCacheado<OpcionesTrabajo>('/trabajos/opciones', 120_000, ctrl.signal)
      .then(setOpciones)
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    return () => ctrl.abort();
  }, [usuario]);

  useEffect(() => {
    if (!ticketCodigo) return;
    const ctrl = new AbortController();
    api.get<TicketDetalle>(`/tickets/${ticketCodigo}`, ctrl.signal).then(t => {
      setTicket(t);
      const fecha = (t.plazo_acordado ?? t.fecha_deseada)?.slice(0, 10) ?? '';
      setConfidencial(t.confidencial);
      setD(x => ({
        ...x, titulo: t.titulo, descripcion: t.descripcion, prioridad: t.prioridad,
        fechaCompromiso: fecha >= hoyISO() ? fecha : '',
        responsablePersonaId: t.asignado_persona_id ? String(t.asignado_persona_id) : x.responsablePersonaId,
      }));
    }).catch(e => { if (!esAborto(e)) setError(`No se pudo leer la solicitud ${ticketCodigo}: ${e.message}`); });
    return () => ctrl.abort();
  }, [ticketCodigo]);

  // El tipo de pieza de la solicitud se aplica cuando ya están los catálogos
  useEffect(() => {
    const tipo = ticket && catalogos?.tiposPieza.find(t => t.nombre === ticket.tipo_pieza);
    if (tipo) elegirTipo(String(tipo.id));
  }, [ticket, catalogos, opciones]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiar = (campo: keyof typeof VACIO) => (e: { target: { value: string } }) => {
    setD(prev => ({ ...prev, [campo]: e.target.value }));
    if (errores[campo]) setErrores(prev => { const c = { ...prev }; delete c[campo]; return c; });
  };
  const tipo = catalogos?.tiposPieza.find(t => String(t.id) === d.tipoPiezaId) ?? null;
  const plantilla = opciones?.plantillas.find(p => String(p.id) === d.plantillaId) ?? null;
  const campos = (tipo && opciones?.camposPorGrupo[tipo.grupo]) || [];
  const piezasPorGrupo = useMemo(() => {
    const g = new Map<string, Catalogos['tiposPieza']>();
    catalogos?.tiposPieza.forEach(t => g.set(t.grupo, [...(g.get(t.grupo) ?? []), t]));
    return [...g.entries()];
  }, [catalogos]);

  // Los flujos que corresponden al tipo de pieza van primero
  const plantillas = useMemo(() => {
    const todas = opciones?.plantillas ?? [];
    if (!tipo) return todas.map(p => ({ p, sugerida: false }));
    return todas.map(p => ({ p, sugerida: p.grupos_pieza.includes(tipo.grupo) })).sort((a, b) => Number(b.sugerida) - Number(a.sugerida));
  }, [opciones, tipo]);

  function elegirTipo(id: string) {
    const nuevo = catalogos?.tiposPieza.find(t => String(t.id) === id);
    const sugerida = nuevo && opciones?.plantillas.find(p => p.grupos_pieza.includes(nuevo.grupo));
    setD(x => {
      const actual = opciones?.plantillas.find(p => String(p.id) === x.plantillaId);
      const sirve = actual && nuevo && actual.grupos_pieza.includes(nuevo.grupo);
      return { ...x, tipoPiezaId: id, plantillaId: sugerida && !sirve ? String(sugerida.id) : x.plantillaId };
    });
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const locales: Record<string, string> = {};
    if (d.titulo.trim().length < 5) locales.titulo = 'El título debe tener al menos 5 caracteres.';
    if (!d.plantillaId) locales.plantillaId = 'Elija el flujo que seguirá el trabajo.';
    if (!d.responsablePersonaId) locales.responsablePersonaId = 'Elija al responsable.';
    if (d.fechaCompromiso && d.fechaCompromiso < hoyISO()) locales.fechaCompromiso = 'La fecha de compromiso no puede ser anterior a hoy.';
    if (Object.keys(locales).length) {
      setErrores(locales);
      setError('Revise los campos señalados antes de crear el trabajo.');
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      const r = await api.post<{ codigo: string }>('/trabajos', {
        ...d, ticketCodigo: ticket?.codigo ?? '', usaIa, confidencial,
        implicados: implicados.filter(id => String(id) !== d.responsablePersonaId),
        datos: Object.fromEntries(campos.map(c => [c.clave, datos[c.clave] ?? '']).filter(([, v]) => v !== '')),
      });
      avisar(`Trabajo ${r.codigo} creado.`);
      void refrescarResumen();
      navegar(`/trabajos/${r.codigo}`);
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
      <Link to={ticket ? `/solicitudes/${ticket.codigo}` : '/trabajos'} className="volver">
        <Icono nombre="atras" tamano={16} />{ticket ? `Solicitud ${ticket.codigo}` : 'Trabajos'}
      </Link>
      <h1>Nuevo trabajo</h1>
      {ticket && (
        <p className="aviso">
          Se crea a partir de la solicitud <strong>{ticket.codigo}</strong> de {ticket.solicitante_nombre} ({ticket.area}).
          Una solicitud puede generar varios trabajos.
        </p>
      )}
      {!catalogos || !opciones ? (
        <div className="tarjeta">{error ? <p className="aviso aviso-error">{error}</p> : <Esqueleto lineas={6} />}</div>
      ) : (
        <form className="tarjeta" onSubmit={enviar} noValidate>
          {error && <p className="aviso aviso-error">{error}</p>}
          <fieldset>
            <legend>Qué se va a hacer</legend>
            <Campo etiqueta="Título" obligatorio error={errores.titulo}>
              <input value={d.titulo} onChange={cambiar('titulo')} maxLength={150} placeholder="Ej.: Reel de plantillas ortopédicas" />
            </Campo>
            <Campo etiqueta="Descripción" error={errores.descripcion} ayuda="Objetivo, mensaje y cualquier referencia útil para quien lo produce.">
              <textarea rows={4} value={d.descripcion} onChange={cambiar('descripcion')} maxLength={5000} />
            </Campo>
            <div className="fila">
              <Campo etiqueta="Tipo de pieza" error={errores.tipoPiezaId}>
                <select value={d.tipoPiezaId} onChange={e => elegirTipo(e.target.value)}>
                  <option value="">Sin definir</option>
                  {piezasPorGrupo.map(([grupo, tipos]) => (
                    <optgroup key={grupo} label={GRUPOS_PIEZA[grupo] ?? grupo}>
                      {tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                    </optgroup>
                  ))}
                </select>
              </Campo>
              <CamposPieza campos={campos} valores={datos} alCambiar={setDatos} />
            </div>
          </fieldset>

          <fieldset>
            <legend>Flujo que seguirá</legend>
            {errores.plantillaId && <p className="aviso aviso-error">{errores.plantillaId}</p>}
            <div className="fila" role="radiogroup" aria-label="Flujo">
              {plantillas.map(({ p, sugerida }) => (
                <label key={p.id} className="opcion opcion-alta">
                  <input type="radio" name="plantilla" checked={d.plantillaId === String(p.id)} onChange={() => setD({ ...d, plantillaId: String(p.id) })} />
                  <span>
                    <strong>{p.nombre}</strong>{sugerida && <span className="chip" style={{ marginLeft: '.4rem' }}>Sugerido</span>}
                    <span className="tenue" style={{ display: 'block', fontSize: '.82rem', fontWeight: 400 }}>{p.area} · {p.etapas.length} etapas</span>
                  </span>
                </label>
              ))}
            </div>
            {plantilla && (
              <ol className="ruta" aria-label="Etapas del flujo">
                {plantilla.etapas.map(e => (
                  <li key={e.id}>
                    <strong>{e.nombre}</strong>
                    <span>{e.niveles.length ? e.niveles.map(n => n.nombre).join(' → ') : 'Sin aprobación'}</span>
                  </li>
                ))}
              </ol>
            )}
          </fieldset>

          <fieldset>
            <legend>Quiénes y para cuándo</legend>
            <div className="fila">
              <Campo etiqueta="Responsable" obligatorio error={errores.responsablePersonaId}>
                <select value={d.responsablePersonaId} onChange={cambiar('responsablePersonaId')}>
                  <option value="">Elija</option>
                  {catalogos.responsables?.map(p => <option key={p.id} value={p.id}>{p.nombre} · {p.area}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Prioridad">
                <select value={d.prioridad} onChange={cambiar('prioridad')}>
                  {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Fecha de compromiso" error={errores.fechaCompromiso}>
                <input type="date" min={hoyISO()} value={d.fechaCompromiso} onChange={cambiar('fechaCompromiso')} />
              </Campo>
            </div>
            <SelectorEquipo personas={catalogos.responsables ?? []} responsableId={d.responsablePersonaId} elegidos={implicados} alCambiar={setImplicados} />
            <label className="check">
              <input type="checkbox" checked={usaIa} onChange={e => setUsaIa(e.target.checked)} />
              Se usará inteligencia artificial en la producción
            </label>
            <label className="check">
              <input type="checkbox" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />
              Confidencial (solo lo ven quienes participan y quienes tienen permiso)
            </label>
          </fieldset>

          <div className="acciones">
            <Link to="/trabajos" className="boton boton-secundario">Cancelar</Link>
            <button className="boton" disabled={enviando}>{enviando ? 'Creando…' : 'Crear trabajo'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
