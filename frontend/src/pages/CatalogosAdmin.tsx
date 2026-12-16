import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { api, invalidarCacheApi } from '../services/api';
import { useSesion } from '../services/sesion';
import { Campo, Esqueleto, Vacio } from '../components/Campo';
import { Icono, type NombreIcono } from '../components/Icono';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { useAvisos } from '../components/Avisos';
import { useDialogo } from '../components/Dialogo';

interface CampoDef {
  nombre: string; etiqueta: string;
  tipo: 'texto' | 'texto_largo' | 'entero' | 'booleano' | 'opcion' | 'referencia' | 'lista' | 'color';
  requerido?: boolean; opciones?: { valor: string; etiqueta: string }[]; ref?: string; fijo?: boolean;
}
interface Def { clave: string; titulo: string; descripcion: string; campos: CampoDef[]; editable: boolean; total: number; activos: number }
type Fila = Record<string, unknown> & { id: number; activo: boolean };
type Referencias = Record<string, { id: number; nombre: string }[]>;

/** Cómo se presenta cada catálogo: su ícono, su color, cómo se llama un registro y por qué campo se agrupa. */
const PRESENTACION: Record<string, { icono: NombreIcono; tono: string; uno: string; agrupar?: string }> = {
  area: { icono: 'organigrama', tono: 'azul', uno: 'área' },
  sede: { icono: 'edificio', tono: 'turquesa', uno: 'sede', agrupar: 'tipo' },
  lugar: { icono: 'pin', tono: 'verde', uno: 'lugar' },
  tipo_pieza: { icono: 'trabajos', tono: 'violeta', uno: 'tipo de pieza', agrupar: 'grupo' },
  canal: { icono: 'megafono', tono: 'rosa', uno: 'canal', agrupar: 'tipo' },
  tipo_actividad: { icono: 'calendario', tono: 'ambar', uno: 'tipo de actividad' },
  motivo: { icono: 'comentario', tono: 'rojo', uno: 'motivo', agrupar: 'tipo' },
  tipo_requerimiento: { icono: 'caja', tono: 'azul', uno: 'tipo de requerimiento' },
};
const presentacionDe = (clave: string) => PRESENTACION[clave] ?? { icono: 'catalogos' as NombreIcono, tono: 'azul', uno: 'registro' };

const AYUDAS: Record<string, string> = {
  codigo: 'Letras, números y guion bajo. Después no se puede cambiar.',
  orden: 'El número menor aparece primero en las listas.',
};
/** Extensiones de archivo más comunes del equipo; las demás se escriben con "Otro". */
const EXTENSIONES = ['ai', 'psd', 'indd', 'pdf', 'jpg', 'png', 'svg', 'eps', 'tiff', 'gif', 'pptx', 'docx', 'xlsx', 'mp4', 'mov', 'prproj', 'aep', 'mp3', 'wav', 'zip'];
const COLORES = ['#1f4e79', '#2a7651', '#8f5d00', '#b3372b', '#554fa3', '#1b7479', '#a8457e', '#5b6672'];

/** Catálogos editables (RF-10): lo que antes estaba fijo en el sistema viejo. */
export function CatalogosAdmin() {
  const [params, setParams] = useSearchParams();
  const [defs, setDefs] = useState<Def[] | null>(null);
  const [error, setError] = useState('');
  const actual = params.get('lista') ?? '';

  const cargarDefs = useCallback(() => {
    api.get<{ catalogos: Def[] }>('/catalogos/admin').then(r => setDefs(r.catalogos)).catch(e => setError(e.message));
  }, []);
  useEffect(cargarDefs, [cargarDefs]);

  const def = defs?.find(d => d.clave === actual);
  // En celular el menú va en una fila que se desliza: se lleva a la vista el catálogo abierto
  useEffect(() => {
    document.querySelector('.catalogos-menu .activa')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [actual, def]);
  const abrir = (clave: string | null) => setParams(clave ? { lista: clave } : {});

  if (!defs) {
    return (
      <div className="pagina">
        <Cabecera icono="catalogos" titulo="Catálogos">Las listas que usa el sistema, editables sin tocar código.</Cabecera>
        {error ? <p className="aviso aviso-error">{error}</p> : <div className="tarjeta"><Esqueleto lineas={6} /></div>}
      </div>
    );
  }

  if (!def) return <VistaGeneral defs={defs} />;

  return (
    <div className="pagina">
      <Link to="/catalogos" className="volver"><Icono nombre="atras" tamano={16} />Todos los catálogos</Link>
      <div className="lateral catalogos">
        <nav className="tarjeta menu-lateral catalogos-menu" aria-label="Catálogos">
          {defs.map(d => {
            const p = presentacionDe(d.clave);
            return (
              <button key={d.clave} className={`tono-${p.tono} ${d.clave === actual ? 'activa' : ''}`} onClick={() => abrir(d.clave)}>
                <span className="catalogos-menu-nombre"><Icono nombre={p.icono} tamano={17} />{d.titulo}</span>
                <span className="cuenta">{d.total}</span>
              </button>
            );
          })}
        </nav>
        <Lista key={def.clave} def={def} alCambiar={cargarDefs} />
      </div>
    </div>
  );
}

/** Portada: una tarjeta por catálogo con lo que guarda y cuántos registros tiene. */
function VistaGeneral({ defs }: { defs: Def[] }) {
  const total = defs.reduce((n, d) => n + d.total, 0);
  const inactivos = defs.reduce((n, d) => n + (d.total - d.activos), 0);
  return (
    <div className="pagina">
      <Cabecera icono="catalogos" titulo="Catálogos">
        Las listas que alimentan los formularios del sistema: áreas, sedes, tipos de pieza, canales y más. Se editan aquí, sin tocar código.
      </Cabecera>
      <Resumen partes={[
        contar(defs.length, 'catálogo', 'catálogos'),
        contar(total, 'registro en total', 'registros en total'),
        inactivos > 0 && contar(inactivos, 'inactivo', 'inactivos'),
      ]} />
      <div className="catalogos-tarjetas entrar">
        {defs.map(d => {
          const p = presentacionDe(d.clave);
          const sinUso = d.total - d.activos;
          return (
            <Link key={d.clave} to={`/catalogos?lista=${d.clave}`} className={`tarjeta catalogo-tarjeta tono-${p.tono}`}>
              <div className="catalogo-tarjeta-cabecera">
                <span className="catalogo-icono"><Icono nombre={p.icono} tamano={22} /></span>
                <span className="catalogo-flecha"><Icono nombre="flecha" tamano={18} /></span>
              </div>
              <div>
                <h2>{d.titulo}</h2>
                <p>{d.descripcion}</p>
              </div>
              <div className="catalogo-tarjeta-pie">
                <span className="catalogo-numero"><strong>{d.activos}</strong> {d.activos === 1 ? 'activo' : 'activos'}</span>
                {sinUso > 0 && <span className="chip chip-gris">{contar(sinUso, 'inactivo', 'inactivos')}</span>}
                {!d.editable && <span className="chip chip-gris"><Icono nombre="candado" tamano={12} />Solo consulta</span>}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

const FILTROS = [
  { clave: 'activos', texto: 'Activos' },
  { clave: 'inactivos', texto: 'Inactivos' },
  { clave: 'todos', texto: 'Todos' },
] as const;

/** Un catálogo: sus registros (agrupados si corresponde), búsqueda, alta, edición y activar o desactivar. */
function Lista({ def, alCambiar }: { def: Def; alCambiar: () => void }) {
  const { puede } = useSesion();
  const esTI = puede('catalogo.gestionar');
  const avisar = useAvisos();
  const { confirmar } = useDialogo();
  const p = presentacionDe(def.clave);
  const [datos, setDatos] = useState<{ filas: Fila[]; referencias: Referencias } | null>(null);
  const [editando, setEditando] = useState<Fila | 'nuevo' | null>(null);
  const [ver, setVer] = useState<(typeof FILTROS)[number]['clave']>('activos');
  const [texto, setTexto] = useState('');
  const [cambiandoId, setCambiandoId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    api.get<{ filas: Fila[]; referencias: Referencias }>(`/catalogos/admin/${def.clave}`).then(setDatos).catch(e => setError(e.message));
  }, [def.clave]);
  useEffect(cargar, [cargar]);

  const campo = (nombre: string) => def.campos.find(c => c.nombre === nombre);
  const campoGrupo = p.agrupar ? campo(p.agrupar) : undefined;
  const campoColor = def.campos.find(c => c.tipo === 'color');
  const esArbol = def.clave === 'area';
  /** Las columnas de la tabla: el nombre va primero con su código; lo que ya se ve de otra forma no se repite. */
  const columnas = def.campos.filter(c => !['codigo', 'nombre'].includes(c.nombre) && c !== campoGrupo && c !== campoColor
    && !(esArbol && c.nombre === 'area_padre_id'));

  const enTexto = useCallback((c: CampoDef, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '';
    if (c.tipo === 'booleano') return v ? 'Sí' : 'No';
    if (c.tipo === 'opcion') return c.opciones?.find(o => o.valor === v)?.etiqueta ?? String(v);
    if (c.tipo === 'referencia') return datos?.referencias[c.ref!]?.find(r => r.id === v)?.nombre ?? String(v);
    if (c.tipo === 'lista') return (v as string[]).join(', ');
    return String(v);
  }, [datos]);

  const todas = useMemo(() => datos?.filas ?? [], [datos]);
  const activas = todas.filter(f => f.activo).length;
  const cuentas = { activos: activas, inactivos: todas.length - activas, todos: todas.length };
  const buscado = texto.trim().toLowerCase();

  const visibles = useMemo(() => todas.filter(f =>
    (ver === 'todos' || (ver === 'activos') === f.activo)
    && (!buscado || def.campos.some(c => enTexto(c, f[c.nombre]).toLowerCase().includes(buscado))),
  ), [todas, ver, buscado, def.campos, enTexto]);

  /** Las filas en el orden en que se dibujan: por grupo (incluyendo sin grupo), o con subáreas debajo de su área. */
  const bloques = useMemo(() => {
    if (campoGrupo) {
      const opciones = campoGrupo.opciones ?? [];
      const conocidos = new Set(opciones.map(o => o.valor));
      const grupos = opciones.map(o => ({ titulo: o.etiqueta, filas: visibles.filter(f => f[campoGrupo.nombre] === o.valor).map(f => ({ f, hija: false })) }));
      const otros = visibles.filter(f => !conocidos.has(String(f[campoGrupo.nombre] ?? ''))).map(f => ({ f, hija: false }));
      if (otros.length) grupos.push({ titulo: 'Otros', filas: otros });
      return grupos.filter(b => b.filas.length);
    }
    if (esArbol) {
      const ids = new Set(visibles.map(f => f.id));
      const raices = visibles.filter(f => !f.area_padre_id || !ids.has(f.area_padre_id as number));
      return [{ titulo: '', filas: raices.flatMap(r => [{ f: r, hija: false }, ...visibles.filter(h => h.area_padre_id === r.id).map(f => ({ f, hija: true }))]) }];
    }
    return [{ titulo: '', filas: visibles.map(f => ({ f, hija: false })) }];
  }, [visibles, campoGrupo, esArbol]);

  const celda = (c: CampoDef, v: unknown): ReactNode => {
    if (c.tipo === 'booleano') return v ? <span className="si" title="Sí"><Icono nombre="check" tamano={15} /></span> : <span className="tenue" title="No">—</span>;
    const t = enTexto(c, v);
    if (!t) return <span className="tenue">—</span>;
    if (c.tipo === 'lista') return <span className="chips">{(v as string[]).map(x => <span key={x} className="chip chip-gris chip-mono">.{x}</span>)}</span>;
    if (c.tipo === 'opcion') return <span className="chip chip-gris">{t}</span>;
    if (c.tipo === 'entero') return <span className="tenue">{t}</span>;
    return t;
  };

  const cambiarActivo = async (f: Fila) => {
    if (cambiandoId !== null) return;
    if (f.activo) {
      const ok = await confirmar({
        titulo: `Desactivar "${nombreDe(f)}"`,
        texto: 'Dejará de aparecer en los formularios nuevos, pero se conserva en el historial.',
        aceptar: 'Desactivar',
        peligro: true,
      });
      if (!ok) return;
    }
    setError('');
    setCambiandoId(f.id);
    try {
      await api.put(`/catalogos/admin/${def.clave}/${f.id}`, { activo: !f.activo });
      invalidarCacheApi();
      avisar(f.activo ? 'Desactivado: ya no se ofrece en los formularios.' : 'Activado: vuelve a ofrecerse en los formularios.');
      cargar();
      alCambiar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCambiandoId(null);
    }
  };

  const alGuardar = () => { invalidarCacheApi(); setEditando(null); avisar('Guardado.'); cargar(); alCambiar(); };
  const nombreDe = (f: Fila) => String(f.nombre ?? f.codigo ?? `N.º ${f.id}`);
  const padreDe = (f: Fila) => datos?.referencias.area?.find(r => r.id === f.area_padre_id)?.nombre;

  return (
    <section className="pagina catalogo">
      <Cabecera icono={p.icono} tono={p.tono} titulo={def.titulo} acciones={def.editable && (
        <button className="boton" onClick={() => setEditando('nuevo')}><Icono nombre="mas" />Agregar {p.uno}</button>
      )}>
        {def.descripcion}{!def.editable && ' Solo consulta: los cambios los hace TI.'}
      </Cabecera>
      {error && <p className="aviso aviso-error">{error}</p>}

      {!datos ? <div className="tarjeta"><Esqueleto lineas={6} /></div> : (
        <>
          <div className="herramientas">
            <div className="pestanas" role="tablist" aria-label="Qué registros ver">
              {FILTROS.map(f => (
                <button key={f.clave} type="button" role="tab" aria-selected={ver === f.clave} className={ver === f.clave ? 'activa' : ''} onClick={() => setVer(f.clave)}>
                  {f.texto}<span className="cuenta">{cuentas[f.clave]}</span>
                </button>
              ))}
            </div>
            <div className="entrada-icono">
              <Icono nombre="buscar" tamano={16} />
              <input type="search" placeholder={`Buscar en ${def.titulo.toLowerCase()}`} value={texto} onChange={e => setTexto(e.target.value)} />
            </div>
          </div>

          {visibles.length === 0 ? (
            <div className="tarjeta">
              <Vacio personaje={buscado ? 'ramiro' : 'rex'} icono={<Icono nombre={p.icono} tamano={38} />}
                titulo={buscado ? 'Ningún registro coincide con la búsqueda' : ver === 'inactivos' ? 'No hay registros inactivos'
                  : todas.length ? 'No hay registros activos' : 'Todavía no hay registros'}>
                {buscado ? 'Pruebe con otra palabra o revise las otras pestañas.'
                  : ver === 'inactivos' ? 'Lo que se desactiva deja de ofrecerse en los formularios, pero se conserva aquí.'
                    : todas.length ? 'Lo que hay está desactivado: mírelo en la pestaña Inactivos.'
                    : def.editable ? `Use “Agregar ${p.uno}” para crear el primero.` : undefined}
              </Vacio>
            </div>
          ) : (
            <div className="tabla-envoltura entrar">
              <table className="tabla tabla-catalogo">
                <thead>
                  <tr>
                    <th>{campo('nombre')?.etiqueta ?? 'Nombre'}</th>
                    {columnas.map(c => <th key={c.nombre}>{c.etiqueta.replace(/\s*\(.*\)$/, '')}</th>)}
                    <th>Estado</th>
                    {def.editable && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {bloques.map(b => (
                    <Fragment key={b.titulo}>
                      {b.titulo && (
                        <tr className="fila-grupo">
                          <td colSpan={columnas.length + 2 + (def.editable ? 1 : 0)}>{b.titulo}<span className="cuenta">{b.filas.length}</span></td>
                        </tr>
                      )}
                      {b.filas.map(({ f, hija }) => (
                        <tr key={f.id} className={f.activo ? '' : 'fila-inactiva'}>
                          <td>
                            <div className={`catalogo-nombre ${hija ? 'catalogo-hija' : ''}`}>
                              {campoColor && <span className="catalogo-color" style={{ background: String(f[campoColor.nombre] || 'var(--borde-fuerte)') }} />}
                              <div>
                                <div className="celda-titulo">{nombreDe(f)}</div>
                                <div className="celda-nota">
                                  {!!f.codigo && <span className="codigo">{String(f.codigo)}</span>}
                                  {esArbol && !hija && !!f.area_padre_id && padreDe(f) && <span> · pertenece a {padreDe(f)}</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          {columnas.map(c => <td key={c.nombre}>{celda(c, f[c.nombre])}</td>)}
                          <td>
                            {esTI ? (
                              <button type="button" role="switch" aria-checked={f.activo} className="interruptor" onClick={() => cambiarActivo(f)}
                                title={f.activo ? 'Desactivar: deja de ofrecerse en los formularios' : 'Activar'}>
                                <span className="interruptor-riel" /><span>{f.activo ? 'Activo' : 'Inactivo'}</span>
                              </button>
                            ) : f.activo ? <span className="estado estado-cerrado">Activo</span> : <span className="chip chip-gris">Inactivo</span>}
                          </td>
                          {def.editable && (
                            <td className="celda-acciones">
                              <button className="boton boton-secundario boton-chico" onClick={() => setEditando(f)}><Icono nombre="editar" tamano={14} />Editar</button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Resumen partes={todas.length === 0 ? [] : [
            buscado || ver !== 'todos' ? `Se muestran ${visibles.length} de ${todas.length}` : contar(todas.length, 'registro', 'registros'),
            'Lo inactivo no se borra: se conserva para el historial',
          ]} />
        </>
      )}

      {editando && (
        <FormularioRegistro def={def} uno={p.uno} fila={editando === 'nuevo' ? null : editando} referencias={datos?.referencias ?? {}} filas={todas}
          alCerrar={() => setEditando(null)} alGuardar={alGuardar} />
      )}
    </section>
  );
}

/** Ventana para agregar o editar un registro. */
function FormularioRegistro({ def, uno, fila, referencias, filas, alCerrar, alGuardar }: {
  def: Def; uno: string; fila: Fila | null; referencias: Referencias; filas: Fila[]; alCerrar: () => void; alGuardar: () => void;
}) {
  const [v, setV] = useState<Record<string, unknown>>(() => Object.fromEntries(def.campos.map(c => {
    const actual = fila?.[c.nombre];
    if (c.tipo === 'lista') return [c.nombre, [...((actual as string[]) ?? [])]];
    if (c.tipo === 'booleano') return [c.nombre, !!actual];
    return [c.nombre, actual ?? ''];
  })));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alCerrar]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      if (fila) await api.put(`/catalogos/admin/${def.clave}/${fila.id}`, v);
      else await api.post(`/catalogos/admin/${def.clave}`, v);
      alGuardar();
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  };

  const normales = def.campos.filter(c => c.tipo !== 'booleano');
  const interruptores = def.campos.filter(c => c.tipo === 'booleano');
  const primero = normales.find(c => !(fila && c.fijo))?.nombre;

  // Se dibuja fuera de la página para que el velo cubra toda la ventana, menú incluido
  return createPortal(
    <div className="velo" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <form className="dialogo dialogo-ancho entrar" role="dialog" aria-modal="true" aria-label={fila ? `Editar ${uno}` : `Agregar ${uno}`} onSubmit={enviar}>
        <div className="dialogo-cabecera">
          <div>
            <h2>{fila ? `Editar ${uno}` : `Agregar ${uno}`}</h2>
            <p>{fila ? String(fila.nombre ?? fila.codigo ?? '') : `Se agrega a ${def.titulo.toLowerCase()} y queda disponible en los formularios.`}</p>
          </div>
          <button type="button" className="boton-icono" onClick={alCerrar} aria-label="Cerrar"><Icono nombre="x" /></button>
        </div>
        {error && <p className="aviso aviso-error">{error}</p>}
        <div className="fila">
          {normales.map(c => {
            const bloqueado = !!fila && !!c.fijo;
            const valor = v[c.nombre];
            const poner = (x: unknown) => setV({ ...v, [c.nombre]: x });
            const ayuda = bloqueado ? 'No se cambia: lo usan otros registros.' : AYUDAS[c.nombre];
            // Los que se eligen con botones no van dentro de una etiqueta: al pulsar el título se marcaría el primero
            if (c.tipo === 'lista' || c.tipo === 'color') {
              return (
                <div key={c.nombre} className="campo campo-entero">
                  <span className="campo-etiqueta">{c.etiqueta.replace(/\s*\(separadas por coma\)$/, '')}</span>
                  {c.tipo === 'lista' ? (
                    <ElegirExtensiones valor={valor as string[]} alCambiar={poner}
                      opciones={[...EXTENSIONES, ...filas.flatMap(f => (f[c.nombre] as string[] | null) ?? [])]} />
                  ) : (
                    <span className="elegir-color">
                      {COLORES.map(col => (
                        <button type="button" key={col} className={String(valor).toLowerCase() === col ? 'elegido' : ''} style={{ background: col }}
                          onClick={() => poner(col)} aria-label={`Color ${col}`} />
                      ))}
                      <input type="color" value={String(valor || '#1f4e79')} onChange={e => poner(e.target.value)} title="Otro color" aria-label="Otro color" />
                    </span>
                  )}
                </div>
              );
            }
            return (
              <div key={c.nombre} className={c.tipo === 'texto_largo' ? 'campo-entero' : ''}>
                <Campo etiqueta={c.etiqueta} obligatorio={c.requerido && !bloqueado} ayuda={ayuda}>
                  {c.tipo === 'opcion' ? (
                    <select disabled={bloqueado} value={String(valor)} onChange={e => poner(e.target.value)} autoFocus={c.nombre === primero}>
                      <option value="">Elija</option>
                      {c.opciones!.map(o => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                    </select>
                  ) : c.tipo === 'referencia' ? (
                    <select value={String(valor)} onChange={e => poner(e.target.value)} autoFocus={c.nombre === primero}>
                      <option value="">Ninguno</option>
                      {(referencias[c.ref!] ?? []).filter(r => r.id !== fila?.id || c.ref !== def.clave)
                        .map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                    </select>
                  ) : c.tipo === 'texto_largo' ? (
                    <textarea rows={3} value={String(valor)} onChange={e => poner(e.target.value)} autoFocus={c.nombre === primero} />
                  ) : (
                    <input disabled={bloqueado} type={c.tipo === 'entero' ? 'number' : 'text'} min={c.tipo === 'entero' ? 0 : undefined}
                      value={String(valor ?? '')} onChange={e => poner(e.target.value)} autoFocus={c.nombre === primero} />
                  )}
                </Campo>
              </div>
            );
          })}
        </div>
        {interruptores.map(c => (
          <button type="button" key={c.nombre} role="switch" aria-checked={!!v[c.nombre]} className="interruptor interruptor-fila"
            onClick={() => setV({ ...v, [c.nombre]: !v[c.nombre] })}>
            <span className="interruptor-riel" /><span>{c.etiqueta}</span>
          </button>
        ))}
        <div className="acciones">
          <button type="button" className="boton boton-secundario" onClick={alCerrar}>Cancelar</button>
          <button className="boton" disabled={guardando}>{guardando ? 'Guardando…' : fila ? 'Guardar cambios' : `Agregar ${uno}`}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/**
 * Extensiones de archivo: se marcan las comunes con un clic; "Otro" abre una casilla para escribir una que no esté.
 * Lo escrito se agrega a la lista ya marcado.
 */
function ElegirExtensiones({ valor, opciones, alCambiar }: { valor: string[]; opciones: string[]; alCambiar: (v: string[]) => void }) {
  const [otro, setOtro] = useState(false);
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState('');
  const todas = [...new Set([...opciones, ...valor])];

  const alternar = (x: string) => alCambiar(valor.includes(x) ? valor.filter(y => y !== x) : [...valor, x]);
  const agregar = () => {
    const limpia = texto.trim().toLowerCase().replace(/^\./, '');
    if (!limpia) return;
    if (!/^[a-z0-9]{1,10}$/.test(limpia)) { setAviso('Solo letras y números, sin espacios (máximo 10). Ejemplo: cdr'); return; }
    if (!valor.includes(limpia)) alCambiar([...valor, limpia]);
    setTexto('');
    setAviso('');
  };

  return (
    <>
      <div className="elegir-lista" role="group" aria-label="Extensiones">
        {todas.map(x => {
          const elegida = valor.includes(x);
          return (
            <button type="button" key={x} className={`opcion-chip ${elegida ? 'elegida' : ''}`} aria-pressed={elegida} onClick={() => alternar(x)}>
              {elegida && <Icono nombre="check" tamano={13} />}.{x}
            </button>
          );
        })}
        <button type="button" className={`opcion-chip opcion-otro ${otro ? 'elegida' : ''}`} aria-expanded={otro} onClick={() => { setOtro(!otro); setAviso(''); }}>
          <Icono nombre="mas" tamano={13} />Otro
        </button>
      </div>
      {otro && (
        <div className="elegir-otro">
          <input autoFocus value={texto} maxLength={11} placeholder="Escriba la extensión, por ejemplo: cdr" aria-label="Otra extensión"
            onChange={e => setTexto(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } }} />
          <button type="button" className="boton boton-secundario" onClick={agregar} disabled={!texto.trim()}>Agregar</button>
        </div>
      )}
      {aviso ? <span className="campo-mensaje">{aviso}</span>
        : <span className="campo-ayuda">{valor.length ? `${valor.length} ${valor.length === 1 ? 'marcada' : 'marcadas'}. ` : ''}Marque las que apliquen; si falta alguna, use “Otro”.</span>}
    </>
  );
}
