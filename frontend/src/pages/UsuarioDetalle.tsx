import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, esAborto, invalidarCacheApi, type Catalogos } from '../services/api';
import { useSesion } from '../services/sesion';
import { ALCANCES_DELEGACION, hoyISO, verFecha, verFechaHora } from '../services/formato';
import { Avatar, Campo, Esqueleto } from '../components/Campo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';
import { ElegirRoles, SecretoUnaVez, type Rol } from './Usuarios';

interface Detalle {
  persona: {
    id: number; nombres: string; apellidos: string; correo: string | null; telefono: string | null;
    area_id: number | null; sede_id: number | null; cargo: string | null; es_externo: boolean; activo: boolean;
    usuario_id: number | null; usuario: string | null; cuenta_activa: boolean | null; bloqueado_hasta: string | null;
    debe_cambiar_contrasena: boolean | null; ultimo_acceso_en: string | null;
  };
  roles: { id: number; rol: string; rol_nombre: string; vigente_desde: string; vigente_hasta: string | null; motivo: string | null; vigente: boolean }[];
  delegaciones: { id: number; titular: string; delegado: string; alcance: string; vigente_desde: string; vigente_hasta: string | null; vigente: boolean; activo: boolean }[];
}

export function UsuarioDetalle() {
  const { id } = useParams();
  const { usuario: yo } = useSesion();
  const [d, setD] = useState<Detalle | null>(null);
  const [roles, setRoles] = useState<Rol[]>([]);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisos();
  const { confirmar, pedirTexto } = useDialogo();
  const [secreto, setSecreto] = useState('');
  const ctrlRef = useRef<AbortController | null>(null);

  const cargar = useCallback(() => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setError('');
    api.get<Detalle>(`/usuarios/${id}`, ctrl.signal)
      .then(res => { if (!ctrl.signal.aborted) setD(res); })
      .catch(e => { if (!esAborto(e)) setError(e.message); });
  }, [id]);

  useEffect(() => {
    setD(null);
    setSecreto('');
    setError('');
    cargar();
    return () => { ctrlRef.current?.abort(); };
  }, [cargar]);

  useEffect(() => {
    const ctrl = new AbortController();
    api.get<{ roles: Rol[] }>('/usuarios/opciones', ctrl.signal).then(r => setRoles(r.roles)).catch(() => {});
    api.getCacheado<Catalogos>('/catalogos', 120_000, ctrl.signal).then(setCatalogos).catch(() => {});
    return () => ctrl.abort();
  }, []);

  /** Ejecuta una acción, muestra el resultado y recarga. Devuelve true si tuvo éxito. */
  const hacer = async (promesa: Promise<unknown>, ok: string): Promise<boolean> => {
    setError(''); setSecreto(''); setOcupado(true);
    try {
      const r = await promesa as { contrasenaTemporal?: string };
      if (r?.contrasenaTemporal) setSecreto(r.contrasenaTemporal);
      invalidarCacheApi('/catalogos');
      avisar(ok);
      cargar();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const volver = <Link to="/usuarios" className="volver"><Icono nombre="atras" tamano={16} />Usuarios</Link>;
  if (!d) return <div className="pagina">{volver}{error ? <p className="aviso aviso-error">{error}</p> : <div className="tarjeta"><Esqueleto lineas={6} /></div>}</div>;
  const p = d.persona;
  const esYo = p.usuario_id === yo?.id;
  const bloqueado = !!p.bloqueado_hasta && new Date(p.bloqueado_hasta) > new Date();

  return (
    <div className="pagina">
      {volver}
      <header className="cabecera cabecera-persona">
        <Avatar nombre={`${p.nombres} ${p.apellidos}`} grande />
        <div className="cabecera-texto">
          <h1>{p.nombres} {p.apellidos}</h1>
          <p>{p.cargo ?? 'Sin cargo registrado'}</p>
          <div className="chips" style={{ marginTop: '.45rem' }}>
            {p.usuario ? <span className="chip chip-gris"><Icono nombre="usuario" tamano={13} />{p.usuario}</span> : <span className="chip chip-gris">Sin cuenta de acceso</span>}
            {!p.activo ? <span className="chip chip-gris">Inactiva</span>
              : bloqueado ? <span className="chip chip-rojo">Bloqueada</span>
                : p.usuario && !p.cuenta_activa ? <span className="chip chip-gris">Cuenta desactivada</span>
                  : p.usuario ? <span className="estado estado-cerrado">Activa</span> : null}
          </div>
        </div>
      </header>
      {error && <p className="aviso aviso-error">{error}</p>}
      {secreto && <SecretoUnaVez valor={secreto} />}

      <div className="columnas">
        <EditarPersona d={d} catalogos={catalogos} esYo={esYo} ocupado={ocupado}
          alGuardar={async datos => {
            if (p.activo && !(datos as { activo: boolean }).activo) {
              const ok = await confirmar({
                titulo: `Desactivar a ${p.nombres}`,
                texto: 'Se desactivará su ficha y su cuenta de acceso, y se cerrarán sus sesiones abiertas.',
                aceptar: 'Desactivar',
                peligro: true,
              });
              if (!ok) return false;
            }
            return hacer(api.put(`/usuarios/${p.id}`, datos), 'Datos guardados.');
          }} />

        <section className="tarjeta panel-acciones">
          <h2>Cuenta de acceso</h2>
          {!p.usuario_id ? (
            <CrearCuenta roles={roles} ocupado={ocupado} alCrear={c => hacer(api.post(`/usuarios/${p.id}/cuenta`, c), 'Cuenta creada.')} />
          ) : (
            <>
              <dl className="datos">
                <dt>Usuario</dt><dd className="codigo">{p.usuario}</dd>
                <dt>Estado</dt><dd>{p.cuenta_activa ? (bloqueado ? 'Bloqueada por intentos' : 'Activa') : 'Desactivada'}</dd>
                <dt>Contraseña</dt><dd>{p.debe_cambiar_contrasena ? 'Temporal (debe cambiarla)' : 'Definida por la persona'}</dd>
                <dt>Último ingreso</dt><dd>{verFechaHora(p.ultimo_acceso_en)}</dd>
              </dl>
              <div className="botonera">
                {!esYo && (
                  <button type="button" className="boton boton-secundario boton-chico" disabled={ocupado}
                    onClick={async () => {
                      const si = await confirmar({
                        titulo: 'Reiniciar contraseña', aceptar: 'Reiniciar',
                        texto: 'Se generará una contraseña temporal nueva y se cerrarán las sesiones abiertas de esta persona.',
                      });
                      if (si) void hacer(api.post(`/usuarios/${p.id}/reiniciar-contrasena`), 'Contraseña reiniciada. Sus sesiones abiertas se cerraron.');
                    }}>
                    Reiniciar contraseña
                  </button>
                )}
                {bloqueado && (
                  <button type="button" className="boton boton-secundario boton-chico" disabled={ocupado} onClick={() => void hacer(api.post(`/usuarios/${p.id}/desbloquear`), 'Cuenta desbloqueada.')}>
                    Desbloquear
                  </button>
                )}
                {!esYo && (
                  <button type="button" className={`boton boton-chico ${p.cuenta_activa ? 'boton-peligro' : ''}`} disabled={ocupado}
                    onClick={async () => {
                      const activo = !p.cuenta_activa;
                      const motivo = activo ? '' : await pedirTexto({
                        titulo: 'Desactivar cuenta', aceptar: 'Desactivar', peligro: true,
                        texto: 'La persona no podrá ingresar y sus sesiones abiertas se cerrarán.',
                        campo: { etiqueta: 'Motivo (por ejemplo: fin de contrato)' },
                      });
                      if (motivo === null) return;
                      void hacer(api.post(`/usuarios/${p.id}/cuenta/estado`, { activo, motivo }), activo ? 'Cuenta activada.' : 'Cuenta desactivada y sesiones cerradas.');
                    }}>
                    {p.cuenta_activa ? 'Desactivar cuenta' : 'Activar cuenta'}
                  </button>
                )}
              </div>

              <h2>Roles</h2>
              <table className="tabla">
                <thead><tr><th>Rol</th><th>Vigencia</th><th></th></tr></thead>
                <tbody>
                  {d.roles.map(r => (
                    <tr key={r.id} className={r.vigente ? '' : 'fila-inactiva'}>
                      <td>{r.rol_nombre}{r.motivo && <div className="tenue">{r.motivo}</div>}</td>
                      <td>{verFecha(r.vigente_desde)} → {r.vigente_hasta ? verFecha(r.vigente_hasta) : 'sin fin'}</td>
                      <td>{(r.vigente || r.vigente_desde > hoyISO()) && (
                        <button type="button" className="boton-texto" disabled={ocupado} onClick={async () => {
                          const motivo = await pedirTexto({
                            titulo: `Retirar el rol "${r.rol_nombre}"`, aceptar: 'Retirar rol', peligro: true,
                            campo: { etiqueta: 'Motivo' },
                          });
                          if (motivo !== null) void hacer(api.post(`/usuarios/${p.id}/roles/${r.id}/retirar`, { motivo }), 'Rol retirado.');
                        }}>Retirar</button>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <AsignarRol roles={roles} ocupado={ocupado} alAsignar={datos => hacer(api.post(`/usuarios/${p.id}/roles`, datos), 'Rol asignado.')} />
            </>
          )}

          {!!d.delegaciones.length && (
            <>
              <h2>Delegaciones</h2>
              <ul className="lista">
                {d.delegaciones.map(x => (
                  <li key={x.id} style={{ padding: '.4rem 0' }}>
                    {x.titular} → {x.delegado} ({ALCANCES_DELEGACION[x.alcance] ?? x.alcance}) · {verFecha(x.vigente_desde)} a {x.vigente_hasta ? verFecha(x.vigente_hasta) : 'sin fin'}
                    {!x.activo ? ' · anulada' : x.vigente ? ' · vigente' : ''}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function EditarPersona({ d, catalogos, esYo, ocupado, alGuardar }: {
  d: Detalle; catalogos: Catalogos | null; esYo: boolean; ocupado: boolean; alGuardar: (datos: object) => Promise<boolean>;
}) {
  const p = d.persona;
  const inicial = {
    nombres: p.nombres, apellidos: p.apellidos, correo: p.correo ?? '', telefono: p.telefono ?? '',
    areaId: p.area_id ? String(p.area_id) : '', sedeId: p.sede_id ? String(p.sede_id) : '', cargo: p.cargo ?? '',
  };
  const [v, setV] = useState(inicial);
  const [activo, setActivo] = useState(p.activo);
  useEffect(() => { setV(inicial); setActivo(p.activo); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (c: keyof typeof inicial) => (e: { target: { value: string } }) => setV({ ...v, [c]: e.target.value });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void alGuardar({ ...v, esExterno: p.es_externo, activo });
  };

  return (
    <form className="tarjeta" onSubmit={enviar}>
      <h2>Datos</h2>
      <fieldset>
        <div className="fila">
          <Campo etiqueta="Nombres" obligatorio><input value={v.nombres} onChange={cambiar('nombres')} maxLength={80} /></Campo>
          <Campo etiqueta="Apellidos"><input value={v.apellidos} onChange={cambiar('apellidos')} maxLength={80} /></Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Correo"><input type="email" value={v.correo} onChange={cambiar('correo')} maxLength={120} /></Campo>
          <Campo etiqueta="Teléfono"><input value={v.telefono} onChange={cambiar('telefono')} maxLength={30} /></Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Área">
            <select value={v.areaId} onChange={cambiar('areaId')}>
              <option value="">Sin área</option>
              {catalogos?.areas.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Sede">
            <select value={v.sedeId} onChange={cambiar('sedeId')}>
              <option value="">Sin sede</option>
              {catalogos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta="Cargo"><input value={v.cargo} onChange={cambiar('cargo')} maxLength={80} /></Campo>
        {!esYo && (
          <label className="check">
            <input type="checkbox" checked={activo} onChange={e => setActivo(e.target.checked)} />
            Persona activa (si se desactiva, también se desactiva su cuenta y se cierran sus sesiones)
          </label>
        )}
      </fieldset>
      <div className="acciones"><button className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button></div>
    </form>
  );
}

function CrearCuenta({ roles, ocupado, alCrear }: { roles: Rol[]; ocupado: boolean; alCrear: (c: { usuario: string; roles: string[] }) => Promise<boolean> }) {
  const [usuario, setUsuario] = useState('');
  const [elegidos, setElegidos] = useState<string[]>([]);
  return (
    <form className="formulario-accion" onSubmit={e => { e.preventDefault(); void alCrear({ usuario, roles: elegidos }); }}>
      <p className="tenue" style={{ margin: 0 }}>Esta persona aún no tiene cuenta de acceso.</p>
      <Campo etiqueta="Usuario" obligatorio><input value={usuario} onChange={e => setUsuario(e.target.value.toLowerCase())} maxLength={40} /></Campo>
      <ElegirRoles roles={roles} elegidos={elegidos} alCambiar={setElegidos} />
      <div className="acciones"><button className="boton" disabled={ocupado || !usuario || !elegidos.length}>{ocupado ? 'Creando…' : 'Crear cuenta'}</button></div>
    </form>
  );
}

function AsignarRol({ roles, ocupado, alAsignar }: { roles: Rol[]; ocupado: boolean; alAsignar: (d: object) => Promise<boolean> }) {
  const [v, setV] = useState({ rol: '', desde: '', hasta: '', motivo: '' });
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await alAsignar(v)) setV({ rol: '', desde: '', hasta: '', motivo: '' });
  };
  return (
    <form className="formulario-accion" onSubmit={enviar}>
      <strong>Asignar rol</strong>
      <p className="tenue" style={{ margin: 0 }}>Para un reemplazo temporal (por ejemplo, coordinación durante vacaciones) indique la fecha final.</p>
      <div className="fila">
        <Campo etiqueta="Rol" obligatorio>
          <select value={v.rol} onChange={e => setV({ ...v, rol: e.target.value })}>
            <option value="">Elija</option>
            {roles.map(r => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Desde"><input type="date" value={v.desde} onChange={e => setV({ ...v, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><input type="date" min={v.desde || undefined} value={v.hasta} onChange={e => setV({ ...v, hasta: e.target.value })} /></Campo>
      </div>
      <Campo etiqueta="Motivo"><input value={v.motivo} onChange={e => setV({ ...v, motivo: e.target.value })} maxLength={500} /></Campo>
      <div className="acciones"><button className="boton boton-secundario" disabled={ocupado || !v.rol}>{ocupado ? 'Asignando…' : 'Asignar'}</button></div>
    </form>
  );
}

