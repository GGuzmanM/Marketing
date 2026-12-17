import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, esAborto, type TrabajoResumen } from '../services/api';
import { hayCapaAbierta } from '../services/capas';
import { ESTADOS_TRABAJO, ESTADOS_VERSION, guardarLocal, hoyISO, leerLocal, verFecha, verFechaHora } from '../services/formato';
import { Equipo, Esqueleto, EstadoEtiqueta, Plazo, Vacio, nombresEquipo } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { Icono } from '../components/Icono';
import { PanelRapido, type SeleccionRapida } from '../components/PanelRapido';
import { useSesion } from '../services/sesion';
import { Prioridad } from './Solicitudes';

const ABIERTOS = 'pendiente,en_curso,en_revision,por_corregir';
const ESTADOS_ABIERTOS = ABIERTOS.split(',');
const TERMINADOS = ['aprobado', 'publicado', 'entregado'];

const FILTROS = [
  { clave: 'abiertos', texto: 'Abiertos', estados: ABIERTOS },
  { clave: 'revision', texto: 'En revisión', estados: 'en_revision' },
  { clave: 'terminados', texto: 'Terminados', estados: 'aprobado,publicado,entregado' },
  { clave: 'detenidos', texto: 'En pausa o descartados', estados: 'en_pausa,descartado' },
  { clave: 'todos', texto: 'Todos', estados: '' },
];

/** Columnas del tablero: de lo que falta empezar a lo que espera decisión. */
const COLUMNAS = [
  { titulo: 'Por empezar', tono: 'azul', estados: ['pendiente'] },
  { titulo: 'En curso', tono: 'violeta', estados: ['en_curso'] },
  { titulo: 'En revisión', tono: 'ambar', estados: ['en_revision'] },
  { titulo: 'Por corregir', tono: 'rojo', estados: ['por_corregir'] },
];

interface Guion { codigo: string; titulo: string; etapa: string; numero: number; estado: string; extracto: string; actualizado_en: string }

export function Trabajos() {
  const { puede } = useSesion();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const vistaCruda = params.get('vista') ?? leerLocal('mkt_vista_trabajos') ?? 'tablero';
  const vista = vistaCruda === 'lista' || vistaCruda === 'guiones' ? vistaCruda : 'tablero';
  const filtro = FILTROS.find(f => f.clave === params.get('ver')) ?? FILTROS[0];
  const mias = params.get('mias') === '1';
  const rapido = params.get('rapido') ?? '';
  const buscado = params.get('q') ?? '';
  const [texto, setTexto] = useState(buscado);
  const [trabajos, setTrabajos] = useState<TrabajoResumen[] | null>(null);
  const [guiones, setGuiones] = useState<Guion[] | null>(null);
  const [error, setError] = useState('');
  const [seleccion, setSeleccion] = useState<SeleccionRapida>(null);
  const [recarga, setRecarga] = useState(0);
  const buscadorRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || hayCapaAbierta()) return;
      const objetivo = e.target as HTMLElement | null;
      const tag = objetivo?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || objetivo?.isContentEditable) return;
      e.preventDefault();
      buscadorRef.current?.focus();
    };
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, []);

  useEffect(() => { setTexto(buscado); }, [buscado]);

  const cambiar = (clave: string, valor: string | null) =>
    setParams(p => { if (valor) p.set(clave, valor); else p.delete(clave); return p; }, { replace: true });

  useEffect(() => {
    const espera = setTimeout(() => { if (buscado !== texto.trim()) cambiar('q', texto.trim() || null); }, 300);
    return () => clearTimeout(espera);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setError('');
    const ctrl = new AbortController();
    if (vista === 'guiones') {
      setGuiones(null);
      if (buscado.length < 3) return;
      api.get<{ resultados: Guion[] }>(`/trabajos/guiones?texto=${encodeURIComponent(buscado)}`, ctrl.signal)
        .then(r => setGuiones(r.resultados))
        .catch(e => { if (!esAborto(e)) setError(e.message); });
    } else {
      const q = new URLSearchParams();
      const estados = vista === 'tablero' ? ABIERTOS : filtro.estados;
      if (estados) q.set('estado', estados);
      if (buscado) q.set('texto', buscado);
      if (mias) q.set('mias', '1');
      api.get<{ trabajos: TrabajoResumen[] }>(`/trabajos?${q}`, ctrl.signal)
        .then(r => setTrabajos(r.trabajos))
        .catch(e => { if (!esAborto(e)) setError(e.message); });
    }
    return () => ctrl.abort();
  }, [vista, filtro.estados, buscado, mias, recarga]);

  const elegirVista = (v: string) => {
    if (v !== 'guiones') guardarLocal('mkt_vista_trabajos', v);
    cambiar('vista', v);
  };

  const hoy = hoyISO();
  const abiertos = useMemo(() => (trabajos ?? []).filter(t => ESTADOS_ABIERTOS.includes(t.estado)), [trabajos]);
  const urgentes = abiertos.filter(t => t.prioridad === 'urgente').length;
  const atrasados = abiertos.filter(t => !!t.fecha_compromiso && t.fecha_compromiso.slice(0, 10) < hoy).length;
  const porCorregir = abiertos.filter(t => t.estado === 'por_corregir').length;
  const enRevision = abiertos.filter(t => t.estado === 'en_revision').length;

  const visibles = useMemo(() => {
    if (!trabajos) return null;
    if (rapido === 'urgentes') return trabajos.filter(t => ESTADOS_ABIERTOS.includes(t.estado) && t.prioridad === 'urgente');
    if (rapido === 'atrasados') return trabajos.filter(t => ESTADOS_ABIERTOS.includes(t.estado) && !!t.fecha_compromiso && t.fecha_compromiso.slice(0, 10) < hoy);
    if (rapido === 'corregir') return trabajos.filter(t => t.estado === 'por_corregir');
    return trabajos;
  }, [trabajos, rapido, hoy]);

  const alternarRapido = (clave: string) => cambiar('rapido', rapido === clave ? null : clave);

  return (
    <div className="pagina">
      <Cabecera icono="trabajos" titulo="Trabajos" acciones={<>
        <Link to="/flujos" className="boton boton-secundario"><Icono nombre="flujo" />Flujos</Link>
        {puede('trabajo.crear') && <Link to="/trabajos/nuevo" className="boton"><Icono nombre="mas" />Nuevo trabajo</Link>}
      </>}>
        Las piezas en producción, etapa por etapa, hasta publicarlas o entregarlas.
      </Cabecera>

      <div className="barra-filtros">
        <div className="herramientas">
          <div className="botonera">
            <div className="pestanas" role="tablist" aria-label="Vista">
              <button type="button" role="tab" aria-selected={vista === 'tablero'} className={vista === 'tablero' ? 'activa' : ''} onClick={() => elegirVista('tablero')}>
                <Icono nombre="tablero" tamano={16} />Tablero
              </button>
              <button type="button" role="tab" aria-selected={vista === 'lista'} className={vista === 'lista' ? 'activa' : ''} onClick={() => elegirVista('lista')}>
                <Icono nombre="lista" tamano={16} />Lista
              </button>
              <button type="button" role="tab" aria-selected={vista === 'guiones'} className={vista === 'guiones' ? 'activa' : ''} onClick={() => elegirVista('guiones')}>
                <Icono nombre="guion" tamano={16} />Guiones
              </button>
            </div>
            {vista === 'lista' && (
              <div className="pestanas" role="tablist" aria-label="Estado">
                {FILTROS.map(f => (
                  <button key={f.clave} type="button" role="tab" aria-selected={f === filtro} className={f === filtro ? 'activa' : ''}
                    onClick={() => setParams(p => {
                      p.set('ver', f.clave);
                      if (f.clave === 'terminados' || f.clave === 'detenidos') p.delete('rapido');
                      return p;
                    }, { replace: true })}>
                    {f.texto}
                  </button>
                ))}
              </div>
            )}
            {vista !== 'guiones' && (
              <label className="check">
                <input type="checkbox" checked={mias} onChange={e => cambiar('mias', e.target.checked ? '1' : null)} />
                Solo los míos
              </label>
            )}
          </div>
          <div className="entrada-icono">
            <Icono nombre="buscar" tamano={16} />
            <input ref={buscadorRef} type="search" value={texto} onChange={e => setTexto(e.target.value)}
              placeholder={vista === 'guiones' ? 'Buscar una frase dentro de los guiones (/)' : 'Buscar por código o título (/)'} />
          </div>
        </div>

        {vista !== 'guiones' && (urgentes > 0 || atrasados > 0 || porCorregir > 0 || rapido) && (
          <div className="filtros-rapidos" role="group" aria-label="Filtros rápidos">
            {(urgentes > 0 || rapido === 'urgentes') && (
              <button type="button" className={`filtro-chip tono-rojo ${rapido === 'urgentes' ? 'activa' : ''}`} onClick={() => alternarRapido('urgentes')}>
                Urgentes <span className="cuenta">{urgentes}</span>
              </button>
            )}
            {(atrasados > 0 || rapido === 'atrasados') && (
              <button type="button" className={`filtro-chip tono-ambar ${rapido === 'atrasados' ? 'activa' : ''}`} onClick={() => alternarRapido('atrasados')}>
                Atrasados <span className="cuenta">{atrasados}</span>
              </button>
            )}
            {(porCorregir > 0 || rapido === 'corregir') && (
              <button type="button" className={`filtro-chip tono-rojo ${rapido === 'corregir' ? 'activa' : ''}`} onClick={() => alternarRapido('corregir')}>
                Por corregir <span className="cuenta">{porCorregir}</span>
              </button>
            )}
            {rapido && (
              <button type="button" className="boton-texto" style={{ fontSize: '.84rem' }} onClick={() => cambiar('rapido', null)}>
                Quitar filtro
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="aviso aviso-error">{error}</p>}

      {vista === 'guiones' && (
        <section className="tarjeta entrar">
          {buscado.length < 3 && (
            <Vacio personaje="lola" titulo="Busque dentro de los guiones" icono={<Icono nombre="guion" tamano={40} />}>
              Escriba al menos 3 letras: una frase, un producto o el nombre de una campaña.
            </Vacio>
          )}
          {buscado.length >= 3 && guiones === null && !error && <Esqueleto />}
          {guiones?.length === 0 && <Vacio personaje="ramiro" titulo="Ningún guion contiene ese texto" icono={<Icono nombre="buscar" tamano={36} />} />}
          {!!guiones?.length && (
            <ul className="resultados">
              {guiones.map(g => (
                <li key={`${g.codigo}-${g.etapa}-${g.numero}`}>
                  <Link to={`/trabajos/${g.codigo}`}>
                    <span className="botonera">
                      <span className="codigo">{g.codigo}</span>
                      <strong>{g.titulo}</strong>
                      <span className="chip chip-gris">{g.etapa} v{g.numero} · {ESTADOS_VERSION[g.estado] ?? g.estado}</span>
                    </span>
                    <span className="extracto">…<Resaltado texto={g.extracto} buscado={buscado} />…</span>
                    <span className="tenue" style={{ fontSize: '.8rem' }}>Última edición: {verFechaHora(g.actualizado_en)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {vista !== 'guiones' && visibles === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {vista !== 'guiones' && !!visibles?.length && (
        <Resumen partes={[
          contar(visibles.length, vista === 'tablero' ? 'trabajo abierto' : 'trabajo', vista === 'tablero' ? 'trabajos abiertos' : 'trabajos'),
          enRevision > 0 && !rapido && `${enRevision} en revisión`,
          urgentes > 0 && !rapido && contar(urgentes, 'urgente', 'urgentes'),
          atrasados > 0 && !rapido && contar(atrasados, 'atrasado', 'atrasados'),
        ]} />
      )}

      {visibles && vista === 'tablero' && (visibles.length === 0 && !buscado && !rapido && !mias ? (
        <div className="tarjeta">
          <Vacio personaje="gabo" titulo="Todavía no hay trabajos abiertos" icono={<Icono nombre="trabajos" tamano={40} />}>
            Cuando abra una pieza en producción aparecerá aquí organizada por estado.
          </Vacio>
        </div>
      ) : (
        <div className="tablero entrar">
          {COLUMNAS.map(col => {
            const fichas = visibles.filter(t => col.estados.includes(t.estado));
            return (
              <section key={col.titulo} className={`columna tono-${col.tono}`} aria-label={col.titulo}>
                <div className="columna-titulo"><span>{col.titulo}</span><span>{fichas.length}</span></div>
                {fichas.length === 0 && <p className="columna-vacia">Nada por aquí</p>}
                {fichas.map(t => <FichaTrabajo key={t.id} t={t} alVistaRapida={codigo => setSeleccion({ tipo: 'trabajo', codigo })} />)}
              </section>
            );
          })}
        </div>
      ))}

      {visibles && vista === 'lista' && (visibles.length === 0 ? (
        <div className="tarjeta">
          <Vacio personaje={buscado ? 'ramiro' : 'rex'} titulo="No hay trabajos con este filtro" icono={<Icono nombre="trabajos" tamano={40} />}>
            Pruebe con otra pestaña o borre la búsqueda.
          </Vacio>
        </div>
      ) : (
        <div className="tabla-envoltura entrar">
          <table className="tabla">
            <thead>
              <tr><th>Código</th><th>Trabajo</th><th>Etapa</th><th>Equipo</th><th>Compromiso</th><th>Estado</th><th aria-label="Vista rápida" /></tr>
            </thead>
            <tbody>
              {visibles.map(t => (
                <tr key={t.id} className="fila-clic" onClick={() => navegar(`/trabajos/${t.codigo}`)}>
                  <td><Link className="codigo" to={`/trabajos/${t.codigo}`} onClick={e => e.stopPropagation()}>{t.codigo}</Link></td>
                  <td>
                    <div className="celda-titulo">{t.titulo} <Prioridad valor={t.prioridad} /></div>
                    <div className="celda-nota">{t.plantilla}{t.tipo_pieza ? ` · ${t.tipo_pieza}` : ''}{t.ticket_codigo ? ` · ${t.ticket_codigo}` : ''}</div>
                  </td>
                  <td>
                    {t.etapa_actual && t.etapa_orden && t.etapas_total ? (
                      <div className="celda-etapa">
                        <span className="sin-corte">{t.etapa_actual}</span>
                        <MiniPasos actual={t.etapa_orden} total={t.etapas_total} terminado={TERMINADOS.includes(t.estado)} />
                      </div>
                    ) : <span className="tenue">—</span>}
                  </td>
                  <td><span className="celda-persona"><Equipo nombres={[t.responsable, ...t.equipo]} />{t.equipo.length ? nombresEquipo(t.responsable, t.equipo) : t.responsable}</span></td>
                  <td><Plazo fecha={t.fecha_compromiso} texto={verFecha(t.fecha_compromiso)} cerrado={!ESTADOS_ABIERTOS.includes(t.estado)} /></td>
                  <td><EstadoEtiqueta estado={`t-${t.estado}`} texto={ESTADOS_TRABAJO[t.estado] ?? t.estado} /></td>
                  <td className="celda-acciones" onClick={e => e.stopPropagation()}>
                    <button type="button" className="boton-vista-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
                      onClick={() => setSeleccion({ tipo: 'trabajo', codigo: t.codigo })}>
                      <Icono nombre="ojo" tamano={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <PanelRapido seleccion={seleccion} alCerrar={() => setSeleccion(null)} alCambiar={() => setRecarga(n => n + 1)} />
    </div>
  );
}

/** Indicador segmentado por etapas (evita que etapa 1 de 4 luzca como 0% vacío). */
function MiniPasos({ actual, total, terminado, etiqueta }: { actual: number; total: number; terminado?: boolean; etiqueta?: string }) {
  return (
    <div className="avance" title={`Etapa ${actual} de ${total}`}>
      <span className="mini-pasos" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => {
          const n = i + 1;
          const cls = terminado || n < actual ? 'hecho' : n === actual ? 'actual' : '';
          return <i key={n} className={cls} />;
        })}
      </span>
      <span className="sin-corte">{etiqueta ? `${etiqueta} · ` : ''}{actual}/{total}</span>
    </div>
  );
}

function Resaltado({ texto, buscado }: { texto: string; buscado: string }) {
  const i = texto.toLowerCase().indexOf(buscado.toLowerCase());
  if (i < 0) return <>{texto}</>;
  return <>{texto.slice(0, i)}<mark>{texto.slice(i, i + buscado.length)}</mark>{texto.slice(i + buscado.length)}</>;
}

/** Tarjeta de un trabajo en el tablero, con su avance segmentado por etapas. */
export function FichaTrabajo({ t, alVistaRapida }: { t: TrabajoResumen; alVistaRapida?: (codigo: string) => void }) {
  const fecha = t.fecha_compromiso?.slice(0, 10) ?? null;
  const vencida = !!fecha && fecha < hoyISO();
  return (
    <div className={`ficha-envoltura ${t.prioridad === 'urgente' ? 'ficha-urgente' : t.prioridad === 'alta' ? 'ficha-alta' : ''}`}>
      <Link to={`/trabajos/${t.codigo}`} className="ficha">
        <div className="ficha-cabecera">
          <span className="codigo">{t.codigo}</span>
          <span className="botonera" style={{ gap: '.25rem' }}>
            {t.confidencial && <span className="chip chip-gris">Confidencial</span>}
            <Prioridad valor={t.prioridad} />
          </span>
        </div>
        <div className="ficha-titulo">{t.titulo}</div>
        <div className="tenue" style={{ fontSize: '.84rem' }}>{t.tipo_pieza ?? t.plantilla}{t.ticket_codigo ? ` · ${t.ticket_codigo}` : ''}</div>
        {t.etapa_actual && t.etapa_orden && t.etapas_total > 0 && (
          <MiniPasos actual={t.etapa_orden} total={t.etapas_total} etiqueta={t.etapa_actual} />
        )}
        <div className="ficha-pie">
          <span title={[t.responsable, ...t.equipo].join(', ')}><Equipo nombres={[t.responsable, ...t.equipo]} /><span className={`corte ${t.equipo.length ? 'corte-equipo' : ''}`}>{nombresEquipo(t.responsable, t.equipo)}</span></span>
          {fecha && <span className={`ficha-fecha ${vencida ? 'texto-alerta' : ''}`}><Icono nombre="calendario" tamano={14} />{verFecha(fecha)}</span>}
        </div>
      </Link>
      {alVistaRapida && (
        <button type="button" className="ficha-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
          onClick={() => alVistaRapida(t.codigo)}>
          <Icono nombre="ojo" tamano={15} />
        </button>
      )}
    </div>
  );
}
