import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, esAborto, mensajeDe } from '../services/api';
import { verFechaHora } from '../services/formato';
import { Avatar, Campo, Esqueleto, Vacio } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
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

const OPERACIONES: Record<string, { texto: string; tono: string }> = {
  I: { texto: 'Alta', tono: 'verde' },
  U: { texto: 'Cambio', tono: 'ambar' },
  D: { texto: 'Eliminación', tono: 'rojo' },
};
/** Color de cada evento: verde lo normal, rojo lo que conviene mirar, gris lo demás. */
const TONO_EVENTO: Record<string, string> = {
  login_ok: 'verde', desbloqueo: 'verde',
  login_fallido: 'rojo', bloqueo: 'rojo', acceso_denegado: 'rojo',
  cambio_contrasena: 'ambar', reseteo_contrasena: 'ambar', rol_asignado: 'ambar', rol_retirado: 'ambar',
};
const VACIOS = { tabla: '', registroId: '', usuarioId: '', tipo: '', desde: '', hasta: '' };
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
  const [f, setF] = useState(VACIOS);
  const [registros, setRegistros] = useState<(Cambio | Evento)[] | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [error, setError] = useState('');
  const controlRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    api.get<typeof opciones>('/auditoria/opciones', ctrl.signal)
      .then(setOpciones)
      .catch(e => { if (!esAborto(e)) setError(mensajeDe(e)); });
    return () => ctrl.abort();
  }, []);

  const buscar = useCallback(async (vistaActual: 'cambios' | 'eventos', filtros: typeof VACIOS) => {
    controlRef.current?.abort();
    const ctrl = new AbortController();
    controlRef.current = ctrl;

    setError('');
    setRegistros(null);
    setAbierto(null);
    const permitidos = vistaActual === 'cambios'
      ? { tabla: filtros.tabla, registroId: filtros.registroId, usuarioId: filtros.usuarioId, desde: filtros.desde, hasta: filtros.hasta }
      : { tipo: filtros.tipo, usuarioId: filtros.usuarioId, desde: filtros.desde, hasta: filtros.hasta };
    const q = new URLSearchParams(Object.entries(permitidos).filter(([, v]) => v));
    try {
      const r = await api.get<{ registros: (Cambio | Evento)[] }>(`/auditoria/${vistaActual}?${q}`, ctrl.signal);
      if (!ctrl.signal.aborted) setRegistros(r.registros);
    } catch (err) {
      if (!esAborto(err)) setError(mensajeDe(err));
    }
  }, []);

  useEffect(() => {
    void buscar(vista, f);
    return () => { controlRef.current?.abort(); };
  }, [vista]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiarVista = (v: 'cambios' | 'eventos') => {
    if (v === vista) return;
    // Limpia filtros exclusivos de la otra pestaña para evitar búsquedas cruzadas
    setF(prev => v === 'cambios' ? { ...prev, tipo: '' } : { ...prev, tabla: '', registroId: '' });
    setRegistros(null);
    setAbierto(null);
    setVista(v);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void buscar(vista, f);
  };

  const diferencias = (c: Cambio) => {
    const campos = c.campos_cambiados ?? Object.keys(c.datos_despues ?? c.datos_antes ?? {});
    return campos.filter(k => !OCULTAS.has(k) && !['actualizado_en', 'actualizado_por'].includes(k))
      .map(k => ({ campo: k, antes: c.datos_antes?.[k], despues: c.datos_despues?.[k] }));
  };
  const ver = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const conFiltros = vista === 'cambios'
    ? !!(f.tabla || f.registroId || f.usuarioId || f.desde || f.hasta)
    : !!(f.tipo || f.usuarioId || f.desde || f.hasta);
  const limpiar = () => { setF(VACIOS); void buscar(vista, VACIOS); };
  const quien = (nombre: string | null, usuario: string | null, otro?: string | null) => {
    const n = nombre ?? usuario ?? otro;
    return n ? <span className="celda-persona"><Avatar nombre={n} chico />{n}</span> : <span className="tenue sin-corte">Sistema o formulario</span>;
  };

  return (
    <div className="pagina">
      <Cabecera icono="auditoria" titulo="Auditoría">Quién cambió qué y cuándo. Solo lectura: aquí nada se edita ni se borra.</Cabecera>
      <div className="pestanas" role="tablist" aria-label="Tipo de auditoría" style={{ alignSelf: 'flex-start' }}>
        <button type="button" role="tab" aria-selected={vista === 'cambios'} className={vista === 'cambios' ? 'activa' : ''} onClick={() => cambiarVista('cambios')}>
          <Icono nombre="editar" tamano={16} />Cambios en los datos
        </button>
        <button type="button" role="tab" aria-selected={vista === 'eventos'} className={vista === 'eventos' ? 'activa' : ''} onClick={() => cambiarVista('eventos')}>
          <Icono nombre="candado" tamano={16} />Eventos de seguridad
        </button>
      </div>

      <form className="tarjeta filtros" onSubmit={enviar}>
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
          <Campo etiqueta="Hasta"><input type="date" min={f.desde || undefined} value={f.hasta} onChange={e => setF({ ...f, hasta: e.target.value })} /></Campo>
        </div>
        <div className="acciones">
          {conFiltros && <button type="button" className="boton boton-secundario" onClick={limpiar}>Quitar filtros</button>}
          <button className="boton"><Icono nombre="buscar" tamano={16} />Buscar</button>
        </div>
      </form>

      {error && <p className="aviso aviso-error">{error}</p>}
      {registros === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {registros?.length === 0 && (
        <div className="tarjeta">
          <Vacio personaje={conFiltros ? 'rex' : 'ada'} titulo="Sin registros con estos filtros" icono={<Icono nombre="auditoria" tamano={40} />} />
        </div>
      )}
      {!!registros?.length && (
        <>
          <Resumen partes={[
            contar(registros.length, vista === 'cambios' ? 'cambio' : 'evento', vista === 'cambios' ? 'cambios' : 'eventos'),
            'Los más recientes primero',
            registros.length >= 500 && 'Se muestran como máximo 500: afine los filtros para ver más atrás',
            vista === 'cambios' && 'Pulse una fila para ver el antes y el después',
          ]} />
          <div className="tabla-envoltura">
            <table className="tabla">
              {vista === 'cambios' ? (
                <>
                  <thead><tr><th>Fecha</th><th>Usuario</th><th>Operación</th><th>Dónde</th><th>Campos</th><th></th></tr></thead>
                  <tbody>
                    {(registros as Cambio[]).map(c => {
                      const op = OPERACIONES[c.operacion] ?? { texto: c.operacion ?? '?', tono: 'gris' };
                      const expandida = abierto === c.id;
                      const alternar = () => setAbierto(expandida ? null : c.id);
                      return (
                        <Fragment key={c.id}>
                          <tr className={`fila-clic ${expandida ? 'fila-abierta' : ''}`} tabIndex={0} role="button" aria-expanded={expandida}
                            onClick={alternar} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } }}>
                            <td className="tenue sin-corte">{verFechaHora(c.ocurrido_en)}</td>
                            <td>{quien(c.nombre, c.usuario)}</td>
                            <td><span className={`chip chip-${op.tono}`}>{op.texto}</span></td>
                            <td className="sin-corte"><span className="codigo">{c.tabla}</span>{c.registro_id && <span className="tenue"> · n.º {c.registro_id}</span>}</td>
                            <td><CamposCambiados campos={diferencias(c).map(d => d.campo)} /></td>
                            <td className="celda-flecha"><Icono nombre="abajo" tamano={16} /></td>
                          </tr>
                          {expandida && (
                            <tr className="fila-detalle"><td colSpan={6}>
                              <div className="cambio-detalle entrar">
                                <div className="cambio-fila cambio-titulos"><span>Campo</span><span>Antes</span><span>Después</span></div>
                                {diferencias(c).map(d => (
                                  <div className="cambio-fila" key={d.campo}>
                                    <span className="codigo">{d.campo}</span>
                                    <pre className={`json ${c.operacion === 'I' ? '' : 'cambio-antes'}`}>{ver(d.antes)}</pre>
                                    <pre className={`json ${c.operacion === 'D' ? '' : 'cambio-despues'}`}>{ver(d.despues)}</pre>
                                  </div>
                                ))}
                                {diferencias(c).length === 0 && <p className="tenue" style={{ margin: 0 }}>Sin campos visibles en este cambio.</p>}
                                {c.ip && <p className="tenue" style={{ margin: '.5rem 0 0', fontSize: '.82rem' }}>Desde la IP <span className="codigo">{c.ip}</span></p>}
                              </div>
                            </td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </>
              ) : (
                <>
                  <thead><tr><th>Fecha</th><th>Evento</th><th>Usuario</th><th>IP</th><th>Detalle</th></tr></thead>
                  <tbody>
                    {(registros as Evento[]).map(e => (
                      <tr key={e.id}>
                        <td className="tenue sin-corte">{verFechaHora(e.ocurrido_en)}</td>
                        <td><span className={`chip chip-${TONO_EVENTO[e.tipo] ?? 'gris'}`}>{EVENTOS[e.tipo] ?? e.tipo}</span></td>
                        <td>{quien(e.nombre, e.usuario, e.usuario_intentado)}</td>
                        <td className="codigo">{e.ip ?? '—'}</td>
                        <td>
                          {Object.keys(e.detalle ?? {}).length === 0 ? <span className="tenue">—</span> : (
                            <dl className="detalle-evento">
                              {Object.entries(e.detalle ?? {}).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{ver(v)}</dd></div>)}
                            </dl>
                          )}
                        </td>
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

/** Los campos que cambiaron, como etiquetas; si son muchos, los primeros y cuántos más. */
function CamposCambiados({ campos }: { campos: string[] }) {
  if (!campos.length) return <span className="tenue">—</span>;
  const visibles = campos.slice(0, 4);
  return (
    <span className="chips">
      {visibles.map(c => <span key={c} className="chip chip-gris chip-mono">{c}</span>)}
      {campos.length > visibles.length && <span className="chip chip-gris" title={campos.slice(4).join(', ')}>+{campos.length - visibles.length}</span>}
    </span>
  );
}
