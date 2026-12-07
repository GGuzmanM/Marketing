import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, type TrabajoResumen } from '../services/api';
import { ESTADOS_TRABAJO, ESTADOS_VERSION, hoyISO, verFecha, verFechaHora } from '../services/formato';
import { Equipo, Esqueleto, EstadoEtiqueta, Plazo, Vacio, nombresEquipo } from '../components/Campo';
import { Cabecera, Resumen, contar } from '../components/Cabecera';
import { Icono } from '../components/Icono';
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
  const vista = params.get('vista') ?? localStorage.getItem('mkt_vista_trabajos') ?? 'tablero';
  const filtro = FILTROS.find(f => f.clave === params.get('ver')) ?? FILTROS[0];
  const mias = params.get('mias') === '1';
  const buscado = params.get('q') ?? '';
  const [texto, setTexto] = useState(buscado);
  const [trabajos, setTrabajos] = useState<TrabajoResumen[] | null>(null);
  const [guiones, setGuiones] = useState<Guion[] | null>(null);
  const [error, setError] = useState('');

  const cambiar = (clave: string, valor: string | null) =>
    setParams(p => { if (valor) p.set(clave, valor); else p.delete(clave); return p; }, { replace: true });

  useEffect(() => {
    const espera = setTimeout(() => { if (buscado !== texto.trim()) cambiar('q', texto.trim() || null); }, 300);
    return () => clearTimeout(espera);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setError('');
    let vigente = true;
    if (vista === 'guiones') {
      if (buscado.length < 3) { setGuiones(null); return; }
      api.get<{ resultados: Guion[] }>(`/trabajos/guiones?texto=${encodeURIComponent(buscado)}`)
        .then(r => { if (vigente) setGuiones(r.resultados); })
        .catch(e => { if (vigente) setError(e.message); });
    } else {
      const q = new URLSearchParams();
      const estados = vista === 'tablero' ? ABIERTOS : filtro.estados;
      if (estados) q.set('estado', estados);
      if (buscado) q.set('texto', buscado);
      if (mias) q.set('mias', '1');
      api.get<{ trabajos: TrabajoResumen[] }>(`/trabajos?${q}`)
        .then(r => { if (vigente) setTrabajos(r.trabajos); })
        .catch(e => { if (vigente) setError(e.message); });
    }
    return () => { vigente = false; };
  }, [params, vista]); // eslint-disable-line react-hooks/exhaustive-deps

  const elegirVista = (v: string) => {
    if (v !== 'guiones') localStorage.setItem('mkt_vista_trabajos', v);
    cambiar('vista', v);
  };

  const abiertos = (trabajos ?? []).filter(t => ESTADOS_ABIERTOS.includes(t.estado));
  const urgentes = abiertos.filter(t => t.prioridad === 'urgente').length;
  const atrasados = abiertos.filter(t => !!t.fecha_compromiso && t.fecha_compromiso.slice(0, 10) < hoyISO()).length;
  const enRevision = abiertos.filter(t => t.estado === 'en_revision').length;

  return (
    <div className="pagina">
      <Cabecera icono="trabajos" titulo="Trabajos" acciones={<>
        <Link to="/flujos" className="boton boton-secundario"><Icono nombre="flujo" />Flujos</Link>
        {puede('trabajo.crear') && <Link to="/trabajos/nuevo" className="boton"><Icono nombre="mas" />Nuevo trabajo</Link>}
      </>}>
        Las piezas en producción, etapa por etapa, hasta publicarlas o entregarlas.
      </Cabecera>

      <div className="herramientas">
        <div className="botonera">
          <div className="pestanas" role="tablist" aria-label="Vista">
            <button className={vista === 'tablero' ? 'activa' : ''} onClick={() => elegirVista('tablero')}><Icono nombre="tablero" tamano={16} />Tablero</button>
            <button className={vista === 'lista' ? 'activa' : ''} onClick={() => elegirVista('lista')}><Icono nombre="lista" tamano={16} />Lista</button>
            <button className={vista === 'guiones' ? 'activa' : ''} onClick={() => elegirVista('guiones')}><Icono nombre="guion" tamano={16} />Guiones</button>
          </div>
          {vista === 'lista' && (
            <div className="pestanas">
              {FILTROS.map(f => (
                <button key={f.clave} className={f === filtro ? 'activa' : ''} onClick={() => cambiar('ver', f.clave)}>{f.texto}</button>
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
          <input type="search" value={texto} onChange={e => setTexto(e.target.value)}
            placeholder={vista === 'guiones' ? 'Buscar una frase dentro de los guiones' : 'Buscar por código o título'} />
        </div>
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
                <li key={`${g.codigo}-${g.etapa}`}>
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

      {vista !== 'guiones' && trabajos === null && !error && <div className="tarjeta"><Esqueleto lineas={5} /></div>}
      {vista !== 'guiones' && !!trabajos?.length && (
        <Resumen partes={[
          contar(trabajos.length, vista === 'tablero' ? 'trabajo abierto' : 'trabajo', vista === 'tablero' ? 'trabajos abiertos' : 'trabajos'),
          enRevision > 0 && `${enRevision} en revisión`,
          urgentes > 0 && contar(urgentes, 'urgente', 'urgentes'),
          atrasados > 0 && contar(atrasados, 'atrasado', 'atrasados'),
        ]} />
      )}

      {trabajos && vista === 'tablero' && (
        <div className="tablero entrar">
          {COLUMNAS.map(col => {
            const fichas = trabajos.filter(t => col.estados.includes(t.estado));
            return (
              <section key={col.titulo} className={`columna tono-${col.tono}`} aria-label={col.titulo}>
                <div className="columna-titulo"><span>{col.titulo}</span><span>{fichas.length}</span></div>
                {fichas.length === 0 && <p className="columna-vacia">Nada por aquí</p>}
                {fichas.map(t => <FichaTrabajo key={t.id} t={t} />)}
              </section>
            );
          })}
        </div>
      )}

      {trabajos && vista === 'lista' && (trabajos.length === 0 ? (
        <div className="tarjeta">
          <Vacio personaje="rex" titulo="No hay trabajos con este filtro" icono={<Icono nombre="trabajos" tamano={40} />}>
            Pruebe con otra pestaña o borre la búsqueda.
          </Vacio>
        </div>
      ) : (
        <div className="tabla-envoltura entrar">
          <table className="tabla">
            <thead>
              <tr><th>Código</th><th>Trabajo</th><th>Etapa</th><th>Equipo</th><th>Compromiso</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {trabajos.map(t => (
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
                        <span className="avance" title={`Etapa ${t.etapa_orden} de ${t.etapas_total}`}>
                          <span className="avance-barra"><span style={{ width: `${TERMINADOS.includes(t.estado) ? 100 : Math.round(((t.etapa_orden - 1) / t.etapas_total) * 100)}%` }} /></span>
                          <span>{t.etapa_orden}/{t.etapas_total}</span>
                        </span>
                      </div>
                    ) : <span className="tenue">—</span>}
                  </td>
                  <td><span className="celda-persona"><Equipo nombres={[t.responsable, ...t.equipo]} />{t.equipo.length ? nombresEquipo(t.responsable, t.equipo) : t.responsable}</span></td>
                  <td><Plazo fecha={t.fecha_compromiso} texto={verFecha(t.fecha_compromiso)} cerrado={!ESTADOS_ABIERTOS.includes(t.estado)} /></td>
                  <td><EstadoEtiqueta estado={`t-${t.estado}`} texto={ESTADOS_TRABAJO[t.estado] ?? t.estado} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Resaltado({ texto, buscado }: { texto: string; buscado: string }) {
  const i = texto.toLowerCase().indexOf(buscado.toLowerCase());
  if (i < 0) return <>{texto}</>;
  return <>{texto.slice(0, i)}<mark>{texto.slice(i, i + buscado.length)}</mark>{texto.slice(i + buscado.length)}</>;
}

/** Tarjeta de un trabajo en el tablero, con su avance por etapas. */
export function FichaTrabajo({ t }: { t: TrabajoResumen }) {
  const fecha = t.fecha_compromiso?.slice(0, 10) ?? null;
  const vencida = !!fecha && fecha < hoyISO();
  const avance = t.etapa_orden && t.etapas_total ? Math.round(((t.etapa_orden - 1) / t.etapas_total) * 100) : 0;
  return (
    <Link to={`/trabajos/${t.codigo}`} className={`ficha ${t.prioridad === 'urgente' ? 'ficha-urgente' : t.prioridad === 'alta' ? 'ficha-alta' : ''}`}>
      <div className="ficha-cabecera">
        <span className="codigo">{t.codigo}</span>
        <span className="botonera" style={{ gap: '.25rem' }}>
          {t.confidencial && <span className="chip chip-gris">Confidencial</span>}
          <Prioridad valor={t.prioridad} />
        </span>
      </div>
      <div className="ficha-titulo">{t.titulo}</div>
      <div className="tenue" style={{ fontSize: '.84rem' }}>{t.tipo_pieza ?? t.plantilla}{t.ticket_codigo ? ` · ${t.ticket_codigo}` : ''}</div>
      {t.etapa_actual && (
        <div className="avance" title={`Etapa ${t.etapa_orden} de ${t.etapas_total}`}>
          <span className="avance-barra"><span style={{ width: `${avance}%` }} /></span>
          <span>{t.etapa_actual} · {t.etapa_orden}/{t.etapas_total}</span>
        </div>
      )}
      <div className="ficha-pie">
        <span title={[t.responsable, ...t.equipo].join(', ')}><Equipo nombres={[t.responsable, ...t.equipo]} /><span className={`corte ${t.equipo.length ? 'corte-equipo' : ''}`}>{nombresEquipo(t.responsable, t.equipo)}</span></span>
        {fecha && <span className={`ficha-fecha ${vencida ? 'texto-alerta' : ''}`}><Icono nombre="calendario" tamano={14} />{verFecha(fecha)}</span>}
      </div>
    </Link>
  );
}
