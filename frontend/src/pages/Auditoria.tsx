import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { api } from '../services/api';
import { verFechaHora } from '../services/formato';
import { Campo, Esqueleto, Vacio } from '../components/Campo';
import { Icono } from '../components/Icono';

interface Cambio {
  id: number; tabla: string; registro_id: string | null; operacion: 'I' | 'U' | 'D'; campos_cambiados: string[] | null;
  datos_antes: Record<string, unknown> | null; datos_despues: Record<string, unknown> | null;
  ip: string | null; ocurrido_en: string; usuario: string | null; nombre: string | null;
}
interface Evento {
  id: number; tipo: string; usuario_intentado: string | null; ip: string | null; detalle: Record<string, unknown>;
  ocurrido_en: string; usuario: string | null; nombre: string | null;
}

const OPERACIONES = { I: 'Alta', U: 'Cambio', D: 'Eliminación' };
const EVENTOS: Record<string, string> = {
  login_ok: 'Ingreso', login_fallido: 'Ingreso fallido', logout: 'Salida', bloqueo: 'Bloqueo por intentos',
  desbloqueo: 'Desbloqueo', cambio_contrasena: 'Cambio de contraseña', reseteo_contrasena: 'Reinicio de contraseña',
  rol_asignado: 'Rol asignado', rol_retirado: 'Rol retirado', acceso_denegado: 'Acceso denegado',
  descarga_archivo: 'Descarga de archivo', exportacion: 'Exportación',
};
/** Columnas que nunca se muestran aunque estén en el registro de cambios. */
const OCULTAS = new Set(['hash_contrasena', 'token_hash', 'mfa_secreto', 'clave_validacion_hash']);

/** Consulta de auditoría (Controller y TI): quién cambió qué y cuándo. Solo lectura. */
export function Auditoria() {
  const [vista, setVista] = useState<'cambios' | 'eventos'>('cambios');
  const [opciones, setOpciones] = useState<{ tablas: string[]; usuarios: { id: number; nombre: string }[] }>({ tablas: [], usuarios: [] });
  const [f, setF] = useState({ tabla: '', registroId: '', usuarioId: '', tipo: '', desde: '', hasta: '' });
  const [registros, setRegistros] = useState<(Cambio | Evento)[] | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { api.get<typeof opciones>('/auditoria/opciones').then(setOpciones).catch(e => setError(e.message)); }, []);

  const buscar = async (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    setRegistros(null);
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    try {
      setRegistros((await api.get<{ registros: (Cambio | Evento)[] }>(`/auditoria/${vista}?${q}`)).registros);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  useEffect(() => { buscar(); }, [vista]); // eslint-disable-line react-hooks/exhaustive-deps

  const diferencias = (c: Cambio) => {
    const campos = c.campos_cambiados ?? Object.keys(c.datos_despues ?? c.datos_antes ?? {});
    return campos.filter(k => !OCULTAS.has(k) && !['actualizado_en', 'actualizado_por'].includes(k))
      .map(k => ({ campo: k, antes: c.datos_antes?.[k], despues: c.datos_despues?.[k] }));
  };
  const ver = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

  return (
    <div className="pagina">
      <div>
        <h1>Auditoría</h1>
        <p className="tenue" style={{ margin: 0 }}>Quién cambió qué y cuándo. Solo lectura.</p>
      </div>
      <div className="pestanas" style={{ alignSelf: 'flex-start' }}>
        <button className={vista === 'cambios' ? 'activa' : ''} onClick={() => setVista('cambios')}>Cambios en los datos</button>
        <button className={vista === 'eventos' ? 'activa' : ''} onClick={() => setVista('eventos')}>Eventos de seguridad</button>
      </div>

      <form className="tarjeta" onSubmit={buscar}>
        <div className="fila">
          {vista === 'cambios' ? (
            <>
              <Campo etiqueta="Tabla">
                <select value={f.tabla} onChange={e => setF({ ...f, tabla: e.target.value })}>
                  <option value="">Todas</option>
                  {opciones.tablas.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="N.º de registro"><input value={f.registroId} onChange={e => setF({ ...f, registroId: e.target.value })} /></Campo>
            </>
          ) : (
            <Campo etiqueta="Tipo">
              <select value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>
                <option value="">Todos</option>
                {Object.entries(EVENTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
          )}
          <Campo etiqueta="Usuario">
            <select value={f.usuarioId} onChange={e => setF({ ...f, usuarioId: e.target.value })}>
              <option value="">Todos</option>
              {opciones.usuarios.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Desde"><input type="date" value={f.desde} onChange={e => setF({ ...f, desde: e.target.value })} /></Campo>
          <Campo etiqueta="Hasta"><input type="date" value={f.hasta} onChange={e => setF({ ...f, hasta: e.target.value })} /></Campo>
        </div>
        <div className="acciones" style={{ marginTop: '.9rem' }}><button className="boton"><Icono nombre="buscar" tamano={16} />Buscar</button></div>
      </form>

      {error && <p className="aviso aviso-error">{error}</p>}
      {registros === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {registros?.length === 0 && <div className="tarjeta"><Vacio personaje="rex" titulo="Sin registros con estos filtros" icono={<Icono nombre="auditoria" tamano={40} />} /></div>}
      {!!registros?.length && (
        <>
          <p className="tenue" style={{ margin: 0 }}>Se muestran hasta 500 registros, los más recientes primero.</p>
          <div className="tabla-envoltura">
            <table className="tabla">
              {vista === 'cambios' ? (
                <>
                  <thead><tr><th>Fecha</th><th>Usuario</th><th>Tabla</th><th>Registro</th><th>Operación</th><th>Campos</th></tr></thead>
                  <tbody>
                    {(registros as Cambio[]).map(c => (
                      <Fragment key={c.id}>
                        <tr className="fila-clic" onClick={() => setAbierto(abierto === c.id ? null : c.id)}>
                          <td className="tenue sin-corte">{verFechaHora(c.ocurrido_en)}</td>
                          <td>{c.nombre ?? c.usuario ?? <span className="tenue">Sistema / formulario</span>}</td>
                          <td className="codigo">{c.tabla}</td>
                          <td>{c.registro_id}</td>
                          <td>{OPERACIONES[c.operacion]}</td>
                          <td>{diferencias(c).map(d => d.campo).join(', ')}</td>
                        </tr>
                        {abierto === c.id && (
                          <tr><td colSpan={6}>
                            <table className="tabla">
                              <thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
                              <tbody>{diferencias(c).map(d => (
                                <tr key={d.campo}><td>{d.campo}</td><td><pre className="json">{ver(d.antes)}</pre></td><td><pre className="json">{ver(d.despues)}</pre></td></tr>
                              ))}</tbody>
                            </table>
                            {c.ip && <p className="tenue">IP: {c.ip}</p>}
                          </td></tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </>
              ) : (
                <>
                  <thead><tr><th>Fecha</th><th>Evento</th><th>Usuario</th><th>IP</th><th>Detalle</th></tr></thead>
                  <tbody>
                    {(registros as Evento[]).map(e => (
                      <tr key={e.id}>
                        <td className="tenue sin-corte">{verFechaHora(e.ocurrido_en)}</td>
                        <td>{EVENTOS[e.tipo] ?? e.tipo}</td>
                        <td>{e.nombre ?? e.usuario ?? e.usuario_intentado ?? '—'}</td>
                        <td className="codigo">{e.ip ?? '—'}</td>
                        <td><pre className="json">{Object.keys(e.detalle).length ? JSON.stringify(e.detalle) : ''}</pre></td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
            </table>
          </div>
        </>
      )}
    </div>
  );
}
