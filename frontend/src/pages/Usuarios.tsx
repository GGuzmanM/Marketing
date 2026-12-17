import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, esAborto, ErrorApi, invalidarCacheApi, type Catalogos } from '../services/api';
import { copiarTexto, verFechaHora } from '../services/formato';
import { Avatar, Campo, Esqueleto, Vacio } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { useAvisos } from '../components/Avisos';

export interface Rol { codigo: string; nombre: string; descripcion: string | null; permisos: string[] }
interface PersonaFila {
  id: number; nombres: string; apellidos: string; correo: string | null; area: string | null; cargo: string | null;
  activo: boolean; usuario: string | null; cuenta_activa: boolean | null; bloqueado: boolean;
  debe_cambiar_contrasena: boolean | null; ultimo_acceso_en: string | null; roles: string[];
}

/** Administración de personas y cuentas (Administrador TI). */
export function Usuarios() {
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const buscado = params.get('q') ?? '';
  const [texto, setTexto] = useState(buscado);
  const [datos, setDatos] = useState<{ personas: PersonaFila[]; roles: Rol[] } | null>(null);
  const [error, setError] = useState('');
  const [creando, setCreando] = useState(false);
  const inactivos = params.get('inactivos') === '1';
  const [recarga, setRecarga] = useState(0);

  useEffect(() => { setTexto(buscado); }, [buscado]);

  // Búsqueda en vivo con debounce (igual que Solicitudes y Trabajos)
  useEffect(() => {
    const t = setTimeout(() => {
      if (buscado !== texto.trim()) {
        setParams(p => { if (texto.trim()) p.set('q', texto.trim()); else p.delete('q'); return p; }, { replace: true });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setError('');
    const ctrl = new AbortController();
    const q = new URLSearchParams();
    if (buscado) q.set('texto', buscado);
    if (inactivos) q.set('inactivos', '1');
    api.get<typeof datos>(`/usuarios?${q}`, ctrl.signal)
      .then(setDatos)
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    return () => ctrl.abort();
  }, [buscado, inactivos, recarga]);

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    setParams(p => { if (texto.trim()) p.set('q', texto.trim()); else p.delete('q'); return p; }, { replace: true });
  };
  const nombreRol = (c: string) => datos?.roles.find(r => r.codigo === c)?.nombre ?? c;
  const conCuenta = (datos?.personas ?? []).filter(p => p.usuario).length;
  const bloqueadas = (datos?.personas ?? []).filter(p => p.bloqueado).length;
  const claveTemporal = (datos?.personas ?? []).filter(p => p.activo && p.usuario && p.cuenta_activa && p.debe_cambiar_contrasena).length;

  return (
    <div className="pagina">
      <Cabecera icono="usuarios" titulo="Usuarios" acciones={<>
        <Link to="/delegaciones" className="boton boton-secundario"><Icono nombre="delegaciones" />Delegaciones</Link>
        <button className="boton" onClick={() => setCreando(!creando)}>{creando ? 'Cerrar' : <><Icono nombre="mas" />Nueva persona</>}</button>
      </>}>
        Personas, cuentas de acceso y roles.
      </Cabecera>

      {creando && datos && <NuevaPersona roles={datos.roles} alCrear={() => setRecarga(n => n + 1)} />}

      <div className="herramientas">
        <label className="check">
          <input type="checkbox" checked={inactivos}
            onChange={e => setParams(p => { if (e.target.checked) p.set('inactivos', '1'); else p.delete('inactivos'); return p; })} />
          Mostrar inactivos
        </label>
        <form onSubmit={buscar} className="entrada-icono">
          <Icono nombre="buscar" tamano={16} />
          <input type="search" placeholder="Buscar por nombre, usuario o correo" value={texto} onChange={e => setTexto(e.target.value)} />
        </form>
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}
      {!datos && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {!!datos?.personas.length && (
        <Resumen partes={[
          contar(datos.personas.length, 'persona', 'personas'),
          `${conCuenta} con cuenta`,
          bloqueadas > 0 && contar(bloqueadas, 'bloqueada', 'bloqueadas'),
          claveTemporal > 0 && `${claveTemporal} con clave temporal`,
        ]} />
      )}
      {datos && (datos.personas.length === 0 ? (
        <div className="tarjeta">
          <Vacio personaje={buscado ? 'ramiro' : 'rex'} titulo="No se encontraron personas" icono={<Icono nombre="usuarios" tamano={38} />}>
            {buscado ? 'Pruebe con otro nombre, usuario o correo.' : 'No hay personas activas registradas.'}
          </Vacio>
        </div>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Persona</th><th>Área</th><th>Usuario</th><th>Roles</th><th>Último ingreso</th><th>Estado</th></tr></thead>
            <tbody>
              {datos.personas.map(p => (
                <tr key={p.id} className={`fila-clic ${p.activo ? '' : 'fila-inactiva'}`} onClick={() => navegar(`/usuarios/${p.id}`)}>
                  <td>
                    <span className="celda-persona">
                      <Avatar nombre={`${p.nombres} ${p.apellidos}`} />
                      <span><Link to={`/usuarios/${p.id}`} onClick={e => e.stopPropagation()}><strong>{p.nombres} {p.apellidos}</strong></Link><div className="celda-nota">{p.cargo ?? p.correo ?? 'Sin cargo registrado'}</div></span>
                    </span>
                  </td>
                  <td>{p.area ?? '—'}</td>
                  <td className="codigo">{p.usuario ?? <span className="tenue">sin cuenta</span>}</td>
                  <td><div className="chips">{p.roles.map(r => <span key={r} className="chip">{nombreRol(r)}</span>)}</div></td>
                  <td className="tenue sin-corte">{p.ultimo_acceso_en ? verFechaHora(p.ultimo_acceso_en) : p.usuario ? 'Nunca ingresó' : '—'}</td>
                  <td>
                    {!p.activo ? <span className="chip chip-gris">Inactiva</span>
                      : p.bloqueado ? <span className="chip chip-rojo">Bloqueada</span>
                        : p.usuario && !p.cuenta_activa ? <span className="chip chip-gris">Cuenta desactivada</span>
                          : p.debe_cambiar_contrasena ? <span className="chip chip-ambar">Clave temporal</span>
                            : <span className="estado estado-cerrado">Activa</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

const VACIO = { nombres: '', apellidos: '', correo: '', telefono: '', areaId: '', sedeId: '', cargo: '', usuario: '' };

function NuevaPersona({ roles, alCrear }: { roles: Rol[]; alCrear: () => void }) {
  const navegar = useNavigate();
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [d, setD] = useState(VACIO);
  const [conCuenta, setConCuenta] = useState(true);
  const [rolesElegidos, setRolesElegidos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [creada, setCreada] = useState<{ personaId: number; contrasenaTemporal?: string } | null>(null);

  useEffect(() => { api.getCacheado<Catalogos>('/catalogos').then(setCatalogos).catch(() => null); }, []);
  const cambiar = (c: keyof typeof VACIO) => (e: { target: { value: string } }) => setD({ ...d, [c]: e.target.value });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setError('');
    const locales: Record<string, string> = {};
    if (d.nombres.trim().length < 2) locales.nombres = 'Escriba los nombres (mínimo 2 caracteres).';
    if (conCuenta) {
      if (!/^[a-z0-9._-]{3,40}$/.test(d.usuario.trim())) locales.usuario = 'El usuario debe tener de 3 a 40 letras, números, punto, guion o guion bajo.';
      if (!rolesElegidos.length) locales.roles = 'Asigne al menos un rol a la cuenta.';
    }
    if (Object.keys(locales).length) { setErrores(locales); return; }
    setErrores({});
    setEnviando(true);
    try {
      const { usuario, ...persona } = d;
      setCreada(await api.post('/usuarios', {
        ...persona, esExterno: false,
        cuenta: conCuenta ? { usuario: usuario.trim(), roles: rolesElegidos } : undefined,
      }));
      invalidarCacheApi('/catalogos');
      alCrear();
    } catch (err) {
      const ea = err as ErrorApi;
      if (ea.campos) setErrores(Object.fromEntries(ea.campos.map(c => [c.campo, c.mensaje])));
      setError(ea.message);
    } finally {
      setEnviando(false);
    }
  };

  if (creada) {
    return (
      <section className="tarjeta panel-acciones">
        <p className="aviso aviso-ok">Persona registrada.</p>
        {creada.contrasenaTemporal && <SecretoUnaVez valor={creada.contrasenaTemporal} />}
        <div className="acciones"><button className="boton" onClick={() => navegar(`/usuarios/${creada.personaId}`)}>Ver ficha</button></div>
      </section>
    );
  }

  return (
    <form className="tarjeta entrar" onSubmit={enviar} noValidate>
      {error && <p className="aviso aviso-error">{error}</p>}
      <fieldset>
        <legend>Datos de la persona</legend>
        <div className="fila">
          <Campo etiqueta="Nombres" obligatorio error={errores.nombres}><input value={d.nombres} onChange={cambiar('nombres')} maxLength={80} /></Campo>
          <Campo etiqueta="Apellidos" error={errores.apellidos}><input value={d.apellidos} onChange={cambiar('apellidos')} maxLength={80} /></Campo>
          <Campo etiqueta="Correo" error={errores.correo}><input type="email" value={d.correo} onChange={cambiar('correo')} maxLength={120} /></Campo>
          <Campo etiqueta="Teléfono" error={errores.telefono}><input value={d.telefono} onChange={cambiar('telefono')} maxLength={30} /></Campo>
        </div>
        <div className="fila">
          <Campo etiqueta="Área">
            <select value={d.areaId} onChange={cambiar('areaId')}>
              <option value="">Sin área</option>
              {catalogos?.areas.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Sede">
            <select value={d.sedeId} onChange={cambiar('sedeId')}>
              <option value="">Sin sede</option>
              {catalogos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Cargo"><input value={d.cargo} onChange={cambiar('cargo')} maxLength={80} /></Campo>
        </div>
      </fieldset>
      <fieldset>
        <legend>Acceso al sistema</legend>
        <label className="check">
          <input type="checkbox" checked={conCuenta} onChange={e => setConCuenta(e.target.checked)} />
          Crear cuenta de acceso (si no, queda solo como persona, por ejemplo un modelo o un solicitante frecuente)
        </label>
        {conCuenta && (
          <>
            <Campo etiqueta="Usuario" obligatorio ayuda="Ejemplo: nombre.apellido" error={errores['cuenta.usuario'] ?? errores.usuario}>
              <input value={d.usuario} onChange={e => setD({ ...d, usuario: e.target.value.toLowerCase() })} maxLength={40} />
            </Campo>
            <ElegirRoles roles={roles} elegidos={rolesElegidos} alCambiar={setRolesElegidos} />
            {(errores.roles || errores['cuenta.roles']) && <span className="campo-mensaje" role="alert">{errores.roles ?? errores['cuenta.roles']}</span>}
          </>
        )}
      </fieldset>
      <div className="acciones"><button className="boton" disabled={enviando}>{enviando ? 'Registrando…' : 'Registrar'}</button></div>
    </form>
  );
}

export function ElegirRoles({ roles, elegidos, alCambiar }: { roles: Rol[]; elegidos: string[]; alCambiar: (r: string[]) => void }) {
  return (
    <div className="fila">
      {roles.map(r => (
        <label key={r.codigo} className="check" title={r.descripcion ?? ''}>
          <input type="checkbox" checked={elegidos.includes(r.codigo)}
            onChange={e => alCambiar(e.target.checked ? [...elegidos, r.codigo] : elegidos.filter(x => x !== r.codigo))} />
          {r.nombre}
        </label>
      ))}
    </div>
  );
}

/** La contraseña temporal se muestra una sola vez: no se guarda en ningún lado. */
export function SecretoUnaVez({ valor }: { valor: string }) {
  const avisar = useAvisos();
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    if (await copiarTexto(valor)) {
      setCopiado(true);
      avisar('Contraseña temporal copiada.');
    } else {
      avisar('No se pudo copiar. Seleccione la clave y cópiela manualmente.', 'error');
    }
  };
  return (
    <div className="aviso aviso-alerta">
      <p style={{ margin: '0 0 .5rem' }}>
        <strong>Contraseña temporal.</strong> Entréguela a la persona por un medio separado (no por el mismo correo que el usuario).
        No volverá a mostrarse; el sistema le pedirá cambiarla al primer ingreso.
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
        <div className="secreto" style={{ flex: 1 }}>{valor}</div>
        <button type="button" className="boton boton-chico boton-secundario" onClick={copiar}>
          <Icono nombre={copiado ? 'check' : 'copiar'} tamano={15} />{copiado ? 'Copiada' : 'Copiar'}
        </button>
      </div>
    </div>
  );
}
