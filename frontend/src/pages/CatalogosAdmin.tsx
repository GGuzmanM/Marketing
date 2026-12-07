import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../services/api';
import { useSesion } from '../services/sesion';
import { Campo, Esqueleto } from '../components/Campo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';

interface CampoDef {
  nombre: string; etiqueta: string;
  tipo: 'texto' | 'texto_largo' | 'entero' | 'booleano' | 'opcion' | 'referencia' | 'lista' | 'color';
  requerido?: boolean; opciones?: { valor: string; etiqueta: string }[]; ref?: string; fijo?: boolean;
}
interface Def { clave: string; titulo: string; descripcion: string; campos: CampoDef[]; editable: boolean }
type Fila = Record<string, unknown> & { id: number; activo: boolean };

/** Catálogos editables (RF-10): lo que antes estaba fijo en el sistema viejo. */
export function CatalogosAdmin() {
  const { puede } = useSesion();
  const esTI = puede('catalogo.gestionar');
  const avisar = useAvisos();
  const [defs, setDefs] = useState<Def[]>([]);
  const [actual, setActual] = useState<string>('');
  const [datos, setDatos] = useState<{ filas: Fila[]; referencias: Record<string, { id: number; nombre: string }[]> } | null>(null);
  const [editando, setEditando] = useState<Fila | 'nuevo' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<{ catalogos: Def[] }>('/catalogos/admin').then(r => {
      setDefs(r.catalogos);
      setActual(r.catalogos.find(c => c.editable)?.clave ?? r.catalogos[0]?.clave ?? '');
    }).catch(e => setError(e.message));
  }, []);

  const cargar = useCallback(() => {
    if (!actual) return;
    setDatos(null);
    api.get<typeof datos>(`/catalogos/admin/${actual}`).then(setDatos).catch(e => setError(e.message));
  }, [actual]);
  useEffect(cargar, [cargar]);

  const def = defs.find(d => d.clave === actual);
  const mostrar = (c: CampoDef, v: unknown) => {
    if (v === null || v === undefined || v === '') return '—';
    if (c.tipo === 'booleano') return v ? 'Sí' : 'No';
    if (c.tipo === 'opcion') return c.opciones?.find(o => o.valor === v)?.etiqueta ?? String(v);
    if (c.tipo === 'referencia') return datos?.referencias[c.ref!]?.find(r => r.id === v)?.nombre ?? String(v);
    if (c.tipo === 'lista') return (v as string[]).join(', ') || '—';
    return String(v);
  };

  const cambiarActivo = async (f: Fila) => {
    setError('');
    try {
      await api.put(`/catalogos/admin/${actual}/${f.id}`, { activo: !f.activo });
      avisar(f.activo ? 'Registro desactivado.' : 'Registro activado.');
      cargar();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="pagina">
      <div>
        <h1>Catálogos</h1>
        <p className="tenue" style={{ margin: 0 }}>Las listas que usa el sistema, editables sin tocar código.</p>
      </div>
      {error && <p className="aviso aviso-error">{error}</p>}
      <div className="lateral">
        <nav className="tarjeta menu-lateral">
          {defs.map(d => (
            <button key={d.clave} className={d.clave === actual ? 'activa' : ''} onClick={() => { setActual(d.clave); setEditando(null); }}>
              {d.titulo}
            </button>
          ))}
        </nav>
        {def && (
          <section className="pagina">
            <div className="titulo-seccion">
              <div><h2 style={{ margin: 0 }}>{def.titulo}</h2><p className="tenue" style={{ margin: 0 }}>{def.descripcion}</p></div>
              {def.editable && <button className="boton" onClick={() => setEditando('nuevo')}><Icono nombre="mas" />Agregar</button>}
            </div>
            {editando && (
              <FormularioRegistro def={def} fila={editando === 'nuevo' ? null : editando} referencias={datos?.referencias ?? {}}
                alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); avisar('Guardado.'); cargar(); }} />
            )}
            {!datos ? <div className="tarjeta"><Esqueleto /></div> : (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead><tr>{def.campos.map(c => <th key={c.nombre}>{c.etiqueta}</th>)}<th>Estado</th><th></th></tr></thead>
                  <tbody>
                    {datos.filas.map(f => (
                      <tr key={f.id} className={f.activo ? '' : 'fila-inactiva'}>
                        {def.campos.map(c => <td key={c.nombre}>{mostrar(c, f[c.nombre])}</td>)}
                        <td>{f.activo ? <span className="estado estado-cerrado">Activo</span> : <span className="estado">Inactivo</span>}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {def.editable && <button className="boton-texto" onClick={() => setEditando(f)}>Editar</button>}
                          {esTI && <> · <button className="boton-texto" onClick={() => cambiarActivo(f)}>{f.activo ? 'Desactivar' : 'Activar'}</button></>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function FormularioRegistro({ def, fila, referencias, alCerrar, alGuardar }: {
  def: Def; fila: Fila | null; referencias: Record<string, { id: number; nombre: string }[]>;
  alCerrar: () => void; alGuardar: () => void;
}) {
  const [v, setV] = useState<Record<string, unknown>>(() => Object.fromEntries(def.campos.map(c => {
    const actual = fila?.[c.nombre];
    if (c.tipo === 'lista') return [c.nombre, ((actual as string[]) ?? []).join(', ')];
    if (c.tipo === 'booleano') return [c.nombre, !!actual];
    return [c.nombre, actual ?? ''];
  })));
  const [error, setError] = useState('');

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (fila) await api.put(`/catalogos/admin/${def.clave}/${fila.id}`, v);
      else await api.post(`/catalogos/admin/${def.clave}`, v);
      alGuardar();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form className="formulario-accion entrar" onSubmit={enviar}>
      <strong>{fila ? 'Editar' : 'Agregar'}</strong>
      {error && <p className="aviso aviso-error">{error}</p>}
      <div className="fila">
        {def.campos.map(c => {
          const bloqueado = !!fila && c.fijo;
          const valor = v[c.nombre];
          const poner = (x: unknown) => setV({ ...v, [c.nombre]: x });
          if (c.tipo === 'booleano') {
            return (
              <label key={c.nombre} className="check">
                <input type="checkbox" checked={!!valor} onChange={e => poner(e.target.checked)} /> {c.etiqueta}
              </label>
            );
          }
          return (
            <Campo key={c.nombre} etiqueta={c.etiqueta} obligatorio={c.requerido && !bloqueado}
              ayuda={bloqueado ? 'No se cambia: lo usan otros registros.' : undefined}>
              {c.tipo === 'opcion' ? (
                <select disabled={bloqueado} value={String(valor)} onChange={e => poner(e.target.value)}>
                  <option value="">Elija</option>
                  {c.opciones!.map(o => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </select>
              ) : c.tipo === 'referencia' ? (
                <select value={String(valor)} onChange={e => poner(e.target.value)}>
                  <option value="">Ninguno</option>
                  {(referencias[c.ref!] ?? []).filter(r => r.id !== fila?.id || c.ref !== def.clave)
                    .map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                </select>
              ) : c.tipo === 'texto_largo' ? (
                <textarea rows={3} value={String(valor)} onChange={e => poner(e.target.value)} />
              ) : (
                <input disabled={bloqueado} type={c.tipo === 'entero' ? 'number' : c.tipo === 'color' ? 'color' : 'text'}
                  value={String(valor || (c.tipo === 'color' ? '#1f4e79' : ''))} onChange={e => poner(e.target.value)} />
              )}
            </Campo>
          );
        })}
      </div>
      <div className="acciones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>Cancelar</button>
        <button className="boton">Guardar</button>
      </div>
    </form>
  );
}
