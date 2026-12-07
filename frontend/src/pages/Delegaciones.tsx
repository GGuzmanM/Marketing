import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Catalogos } from '../services/api';
import { useSesion } from '../services/sesion';
import { verFecha } from '../services/formato';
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

const ALCANCES: Record<string, string> = { todo: 'Todo', tickets: 'Solo solicitudes', piezas: 'Solo piezas' };

/** Quien aprueba puede dejar a otra persona aprobando en su lugar por un tiempo (vacaciones, viajes). */
export function Delegaciones() {
  const { usuario, puede } = useSesion();
  const esAdmin = puede('usuario.gestionar');
  const [lista, setLista] = useState<Delegacion[] | null>(null);
  const [personas, setPersonas] = useState<Opcion[]>([]);
  const [error, setError] = useState('');
  const avisar = useAvisos();
  const { pedirTexto } = useDialogo();
  const [v, setV] = useState({ titularId: '', delegadoId: '', alcance: 'tickets', desde: '', hasta: '', motivo: '' });

  const cargar = useCallback(() => {
    api.get<{ delegaciones: Delegacion[] }>('/delegaciones').then(r => setLista(r.delegaciones)).catch(e => setError(e.message));
  }, []);
  useEffect(cargar, [cargar]);
  useEffect(() => {
    if (esAdmin) {
      api.get<{ personas: { id: number; nombres: string; apellidos: string; usuario: string | null; activo: boolean }[] }>('/usuarios')
        .then(r => setPersonas(r.personas.filter(p => p.usuario && p.activo).map(p => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}`.trim() }))))
        .catch(() => null);
    } else {
      api.get<Catalogos>('/catalogos').then(r => setPersonas(r.responsables ?? [])).catch(() => null);
    }
  }, [esAdmin]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/delegaciones', { ...v, titularId: esAdmin ? v.titularId : usuario!.persona_id });
      avisar('Delegación registrada.');
      setV({ ...v, delegadoId: '', motivo: '' });
      cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const anular = async (id: number) => {
    const motivo = await pedirTexto({
      titulo: 'Anular delegación', aceptar: 'Anular', peligro: true,
      texto: 'La persona delegada dejará de poder aprobar en lugar del titular.',
      campo: { etiqueta: 'Motivo (opcional)' },
    });
    if (motivo === null) return;
    try {
      await api.post(`/delegaciones/${id}/anular`, { motivo });
      avisar('Delegación anulada.');
      cargar();
    } catch (err) {
      setError((err as Error).message);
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
              <select value={v.titularId} onChange={e => setV({ ...v, titularId: e.target.value })}>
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
          <Campo etiqueta="Hasta" ayuda="Recomendado: la fecha de regreso"><input type="date" value={v.hasta} onChange={e => setV({ ...v, hasta: e.target.value })} /></Campo>
          <Campo etiqueta="Motivo"><input value={v.motivo} onChange={e => setV({ ...v, motivo: e.target.value })} maxLength={500} /></Campo>
        </div>
        <div className="acciones">
          <button className="boton" disabled={!v.delegadoId || (esAdmin && !v.titularId)}>Registrar delegación</button>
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
                        : <span className="chip chip-ambar">Programada o vencida</span>}
                  </td>
                  <td>{d.activo && (esAdmin || d.titular_persona_id === usuario?.persona_id) && (
                    <button className="boton-texto" onClick={() => anular(d.id)}>Anular</button>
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
