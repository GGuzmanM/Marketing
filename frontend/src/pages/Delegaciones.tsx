import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, esAborto, type Catalogos } from '../services/api';
import { useSesion } from '../services/sesion';
import { ALCANCES_DELEGACION, hoyISO, verFecha } from '../services/formato';
import { Avatar, Campo, Esqueleto, Vacio } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';

interface Delegacion {
  id: number; titular_persona_id: number; titular: string; delegado: string; alcance: string;
  vigente_desde: string; vigente_hasta: string | null; motivo: string | null; activo: boolean; vigente: boolean;
}
interface Opcion { id: number; nombre: string }

const ALCANCES = ALCANCES_DELEGACION;

/** Quien aprueba puede dejar a otra persona aprobando en su lugar por un tiempo (vacaciones, viajes). */
export function Delegaciones() {
  const { usuario, puede, refrescarResumen } = useSesion();
  const esAdmin = puede('usuario.gestionar');
  const [lista, setLista] = useState<Delegacion[] | null>(null);
  const [personas, setPersonas] = useState<Opcion[]>([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [anulandoId, setAnulandoId] = useState<number | null>(null);
  const avisar = useAvisos();
  const { pedirTexto } = useDialogo();
  const [v, setV] = useState({ titularId: '', delegadoId: '', alcance: 'tickets', desde: '', hasta: '', motivo: '' });
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    api.get<{ delegaciones: Delegacion[] }>('/delegaciones', ctrl.signal)
      .then(r => { if (!ctrl.signal.aborted) setLista(r.delegaciones); })
      .catch(e => { if (!esAborto(e)) setError(e.message); });
  }, []);
  useEffect(() => {
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);
  useEffect(() => {
    const ctrl = new AbortController();
    if (esAdmin) {
      api.get<{ personas: { id: number; nombres: string; apellidos: string; usuario: string | null; activo: boolean; cuenta_activa: boolean | null }[] }>('/usuarios', ctrl.signal)
        .then(r => setPersonas(r.personas.filter(p => p.usuario && p.activo && p.cuenta_activa).map(p => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}`.trim() }))))
        .catch(e => { if (!esAborto(e)) setError(e.message); });
    } else {
      api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal)
        .then(r => setPersonas(r.responsables ?? []))
        .catch(e => { if (!esAborto(e)) setError(e.message); });
    }
    return () => ctrl.abort();
  }, [esAdmin]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (v.desde && v.hasta && v.hasta < v.desde) return setError('La fecha final no puede ser anterior a la inicial.');
    setError('');
    setEnviando(true);
    try {
      await api.post('/delegaciones', { ...v, titularId: esAdmin ? v.titularId : usuario!.persona_id });
      avisar('Delegación registrada.');
      setV({ ...v, delegadoId: '', motivo: '' });
      void refrescarResumen();
      cargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const anular = async (id: number) => {
    if (anulandoId !== null) return;
    const motivo = await pedirTexto({
      titulo: 'Anular delegación', aceptar: 'Anular', peligro: true,
      texto: 'La persona delegada dejará de poder aprobar en lugar del titular.',
      campo: { etiqueta: 'Motivo (opcional)' },
    });
    if (motivo === null) return;
    setAnulandoId(id);
    try {
      await api.post(`/delegaciones/${id}/anular`, { motivo });
      avisar('Delegación anulada.');
      void refrescarResumen();
      cargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAnulandoId(null);
    }
  };

  return (
    <div className="pagina">
      <Cabecera icono="delegaciones" titulo="Delegaciones">
        Mientras esté vigente, la persona delegada puede aprobar o rechazar en su lugar. Queda registrado “por delegación de…”.
      </Cabecera>
      {error && <p className="aviso aviso-error">{error}</p>}

      <form className="tarjeta" onSubmit={enviar}>
        <h2>Nueva delegación</h2>
        <p className="tenue" style={{ marginTop: '-.5rem' }}>Útil para vacaciones o viajes: las aprobaciones no se quedan esperando.</p>
        <div className="fila">
          {esAdmin && (
            <Campo etiqueta="Quién delega" obligatorio>
              <select value={v.titularId} onChange={e => {
                const titular = e.target.value;
                setV(prev => ({ ...prev, titularId: titular, delegadoId: prev.delegadoId === titular ? '' : prev.delegadoId }));
              }}>
                <option value="">Elija</option>
                {personas.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>
          )}
          <Campo etiqueta="Quién aprueba en su lugar" obligatorio>
            <select value={v.delegadoId} onChange={e => setV({ ...v, delegadoId: e.target.value })}>
              <option value="">Elija</option>
              {personas.filter(p => p.id !== (esAdmin ? Number(v.titularId) : usuario?.persona_id))
                .map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Alcance">
            <select value={v.alcance} onChange={e => setV({ ...v, alcance: e.target.value })}>
              {Object.entries(ALCANCES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Desde" ayuda="Vacío = hoy"><input type="date" value={v.desde} onChange={e => setV({ ...v, desde: e.target.value })} /></Campo>
          <Campo etiqueta="Hasta" ayuda="Recomendado: la fecha de regreso"><input type="date" min={v.desde || undefined} value={v.hasta} onChange={e => setV({ ...v, hasta: e.target.value })} /></Campo>
          <Campo etiqueta="Motivo"><input value={v.motivo} onChange={e => setV({ ...v, motivo: e.target.value })} maxLength={500} /></Campo>
        </div>
        <div className="acciones">
          <button className="boton" disabled={enviando || !v.delegadoId || (esAdmin && !v.titularId)}>{enviando ? 'Registrando…' : 'Registrar delegación'}</button>
        </div>
      </form>

      {!lista && !error && <div className="tarjeta"><Esqueleto /></div>}
      {lista?.length === 0 && (
        <div className="tarjeta"><Vacio titulo="No hay delegaciones" icono={<Icono nombre="delegaciones" tamano={40} />}>Cuando alguien delegue sus aprobaciones aparecerá aquí.</Vacio></div>
      )}
      {!!lista?.length && (
        <Resumen partes={[
          contar(lista.length, 'delegación', 'delegaciones'),
          contar(lista.filter(d => d.activo && d.vigente).length, 'vigente hoy', 'vigentes hoy'),
        ]} />
      )}
      {!!lista?.length && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Quién delega y a quién</th><th>Alcance</th><th>Vigencia</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {lista.map(d => (
                <tr key={d.id} className={d.activo ? '' : 'fila-inactiva'}>
                  <td>
                    <span className="delegacion">
                      <span className="celda-persona"><Avatar nombre={d.titular} chico />{d.titular}</span>
                      <Icono nombre="flecha" tamano={16} />
                      <span className="celda-persona"><Avatar nombre={d.delegado} chico />{d.delegado}</span>
                    </span>
                  </td>
                  <td><span className="chip chip-gris">{ALCANCES[d.alcance]}</span></td>
                  <td>
                    <span className="sin-corte">{verFecha(d.vigente_desde)} → {d.vigente_hasta ? verFecha(d.vigente_hasta) : 'sin fecha de fin'}</span>
                    {d.motivo && <div className="celda-nota">{d.motivo}</div>}
                  </td>
                  <td>
                    {!d.activo ? <span className="chip chip-gris">Anulada</span>
                      : d.vigente ? <span className="estado estado-cerrado">Vigente</span>
                        : d.vigente_desde > hoyISO() ? <span className="chip chip-ambar">Programada</span>
                          : <span className="chip chip-gris">Vencida</span>}
                  </td>
                  <td>{d.activo && (esAdmin || d.titular_persona_id === usuario?.persona_id) && (
                    <button type="button" className="boton-texto" disabled={anulandoId === d.id} onClick={() => anular(d.id)}>
                      {anulandoId === d.id ? 'Anulando…' : 'Anular'}
                    </button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
