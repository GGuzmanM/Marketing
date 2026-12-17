import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, esAborto, mensajeDe, type TicketResumen } from '../services/api';
import { useSesion } from '../services/sesion';
import { ESTADOS, hoyISO, verFecha, verFechaHora } from '../services/formato';
import { Avatar, Esqueleto, EstadoEtiqueta, Numero, Plazo, Vacio } from '../components/Campo';
import { Icono, type NombreIcono } from '../components/Icono';
import { PanelRapido, type SeleccionRapida } from '../components/PanelRapido';
import { Personaje } from '../components/Personaje';
import { Prioridad } from './Solicitudes';

const ABIERTAS = 'nuevo,por_aprobar,requiere_info,aprobado,en_produccion,por_validar';
const POR_APROBAR = ['nuevo', 'por_aprobar', 'requiere_info'];

const saludo = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
};

/** Pantalla de inicio: lo pendiente primero, métricas visuales y alertas de vencimiento. */
export function Inicio() {
  const { usuario, puede, resumenTrabajos: trabajos, refrescarResumen } = useSesion();
  const ve = puede('ticket.ver');
  const veTrabajos = puede('trabajo.ver');
  const [abiertas, setAbiertas] = useState<TicketResumen[] | null>(null);
  const [mias, setMias] = useState<TicketResumen[] | null>(null);
  const [errorTickets, setErrorTickets] = useState('');
  const [seleccion, setSeleccion] = useState<SeleccionRapida>(null);
  const [actualizando, setActualizando] = useState(false);

  const cargarTickets = useCallback((signal?: AbortSignal) => {
    if (!ve) return;
    setErrorTickets('');
    Promise.all([
      api.get<{ tickets: TicketResumen[] }>(`/tickets?estado=${ABIERTAS}`, signal),
      api.get<{ tickets: TicketResumen[] }>(`/tickets?estado=${ABIERTAS}&mias=1`, signal),
    ])
      .then(([a, m]) => { setAbiertas(a.tickets); setMias(m.tickets); })
      .catch(e => { if (!esAborto(e)) setErrorTickets(mensajeDe(e)); })
      .finally(() => setActualizando(false));
  }, [ve]);

  const refrescarTodo = () => {
    setActualizando(true);
    cargarTickets();
    void refrescarResumen().finally(() => { if (!ve) setActualizando(false); });
  };

  useEffect(() => {
    const ctrl = new AbortController();
    cargarTickets(ctrl.signal);
    return () => ctrl.abort();
  }, [cargarTickets]);

  const contar = (...estados: string[]) => abiertas?.filter(t => estados.includes(t.estado)).length;
  const hoy = hoyISO();
  const urgentes = abiertas?.filter(t => t.prioridad === 'urgente').length ?? 0;
  const atrasadas = useMemo(() => (abiertas ?? []).filter(t => {
    const f = (t.plazo_acordado ?? t.fecha_deseada)?.slice(0, 10);
    return !!f && f < hoy;
  }), [abiertas, hoy]);

  // Quien aprueba ve primero lo que espera su decisión; el resto, lo que tiene asignado
  const aprueba = puede('ticket.aprobar');
  const porAprobar = abiertas?.filter(t => POR_APROBAR.includes(t.estado)) ?? null;

  const cargado = (!ve || (abiertas !== null && mias !== null) || !!errorTickets) && (!veTrabajos || trabajos !== null);
  const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);
  const resumen = [
    { cantidad: atrasadas.length, texto: plural(atrasadas.length, 'solicitud atrasada', 'solicitudes atrasadas'), tono: 'rojo', a: '/solicitudes?vista=tablero&rapido=atrasadas' },
    { cantidad: urgentes, texto: plural(urgentes, 'solicitud urgente', 'solicitudes urgentes'), tono: 'rojo', a: '/solicitudes?vista=tablero&rapido=urgentes' },
    { cantidad: trabajos?.porCorregir ?? 0, texto: plural(trabajos?.porCorregir ?? 0, 'trabajo por corregir', 'trabajos por corregir'), tono: 'ambar', a: '/trabajos?vista=tablero&rapido=corregir' },
    { cantidad: trabajos?.mios ?? 0, texto: plural(trabajos?.mios ?? 0, 'trabajo en el que participa', 'trabajos en los que participa'), tono: 'violeta', a: '/trabajos?vista=tablero&mias=1' },
    { cantidad: mias?.length ?? 0, texto: plural(mias?.length ?? 0, 'solicitud asignada', 'solicitudes asignadas'), tono: 'azul', a: '/solicitudes?vista=tablero&mias=1' },
  ].filter(r => r.cantidad > 0);

  const totalTrabajosAbiertos = (trabajos?.enCurso ?? 0) + (trabajos?.enRevision ?? 0) + (trabajos?.porCorregir ?? 0);
  const totalSolicitudesAbiertas = abiertas?.length ?? 0;
  const puedeAccionPortada = puede('trabajo.crear') || puede('ticket.registrar');

  const segmentosProduccion = useMemo(() => ([
    { clave: 'curso', etiqueta: 'En curso', valor: trabajos?.enCurso ?? 0, color: 'var(--violeta)', a: '/trabajos?vista=tablero' },
    { clave: 'revision', etiqueta: 'En revisión', valor: trabajos?.enRevision ?? 0, color: 'var(--ambar)', a: '/trabajos?vista=lista&ver=revision' },
    { clave: 'corregir', etiqueta: 'Por corregir', valor: trabajos?.porCorregir ?? 0, color: 'var(--rojo)', a: '/trabajos?vista=tablero&rapido=corregir' },
  ]), [trabajos]);

  const barrasSolicitudes = useMemo(() => {
    const cPorAprobar = contar(...POR_APROBAR) ?? 0;
    const cEnProd = contar('aprobado', 'en_produccion') ?? 0;
    const cValidar = contar('por_validar') ?? 0;
    return [
      { etiqueta: 'Por aprobar', valor: cPorAprobar, color: 'var(--ambar)', a: '/solicitudes?vista=lista&ver=pendientes' },
      { etiqueta: 'Aprobadas / en producción', valor: cEnProd, color: 'var(--violeta)', a: '/solicitudes?vista=tablero' },
      { etiqueta: 'Por validar', valor: cValidar, color: 'var(--turquesa)', a: '/solicitudes?vista=tablero' },
      { etiqueta: 'Atrasadas', valor: atrasadas.length, color: 'var(--rojo)', a: '/solicitudes?vista=tablero&rapido=atrasadas' },
    ];
  }, [abiertas, atrasadas.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const mostrarGraficos = (veTrabajos && trabajos !== null) || (ve && abiertas !== null);

  return (
    <div className="pagina">
      <section className="portada portada-con-personaje">
        <Personaje quien="pietro" alto={150} className="portada-personaje" />
        <div className="portada-persona">
          <Avatar nombre={`${usuario?.nombres ?? ''} ${usuario?.apellidos ?? ''}`} grande />
          <div style={{ minWidth: 0 }}>
            <p className="portada-fecha">{new Intl.DateTimeFormat('es-PE', { dateStyle: 'full' }).format(new Date())}</p>
            <h1>{saludo()}, {usuario?.nombres}</h1>
            {cargado && (
              <p className="portada-frase">{resumen.length ? 'Esto es lo que tiene por delante:' : 'Todo al día por ahora. Buen momento para adelantar trabajo.'}</p>
            )}
            {resumen.length > 0 && (
              <div className="portada-resumen">
                {resumen.map(r => (
                  <Link key={r.texto} to={r.a} className={`pastilla tono-${r.tono}`}><strong>{r.cantidad}</strong>{r.texto}</Link>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="botonera">
          <button type="button" className="boton boton-chico boton-secundario" onClick={refrescarTodo} disabled={actualizando} title="Actualizar cifras">
            <Icono nombre="reloj" tamano={15} />{actualizando ? 'Actualizando…' : 'Actualizar'}
          </button>
          {puedeAccionPortada && (
            <>
              {puede('trabajo.crear') && <Link to="/trabajos/nuevo" className="boton boton-secundario"><Icono nombre="mas" />Nuevo trabajo</Link>}
              {puede('ticket.registrar') && <Link to="/solicitudes/registrar" className="boton"><Icono nombre="mas" />Registrar pedido</Link>}
            </>
          )}
        </div>
      </section>

      {errorTickets && (
        <div className="aviso aviso-error" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
          <span>No se pudieron cargar las solicitudes: {errorTickets}</span>
          <button type="button" className="boton boton-chico boton-secundario" onClick={() => { cargarTickets(); void refrescarResumen(); }}>
            Reintentar
          </button>
        </div>
      )}

      {!!trabajos?.porDecidir && (
        <Link to="/aprobaciones" className="llamado">
          <span className="punto punto-ambar"><Icono nombre="aprobar" tamano={18} /></span>
          <span><strong>{trabajos.porDecidir === 1 ? 'Una pieza espera su decisión' : `${trabajos.porDecidir} piezas esperan su decisión`}</strong>
            <span className="tenue" style={{ display: 'block', fontSize: '.86rem' }}>Revise y apruebe desde aquí, también en el celular.</span></span>
          <span className="boton boton-chico">Revisar</span>
        </Link>
      )}

      {ve && veTrabajos && (
        <div className="datos-clave">
          <DatoClave titulo="Solicitudes por aprobar" numero={contar(...POR_APROBAR)} icono="reloj" color="ambar"
            nota="Esperan decisión inicial" a="/solicitudes?vista=lista&ver=pendientes" />
          <DatoClave titulo="Trabajos en curso" numero={trabajos?.enCurso} icono="trabajos" color="violeta"
            nota="Por empezar o en producción" a="/trabajos?vista=tablero" />
          <DatoClave
            titulo={trabajos?.porCorregir ? 'Revisión y corrección' : 'Piezas en revisión'}
            numero={trabajos ? trabajos.enRevision + trabajos.porCorregir : undefined}
            icono={trabajos?.porCorregir ? 'editar' : 'aprobar'}
            color={trabajos?.porCorregir ? 'rojo' : 'ambar'}
            nota={trabajos
              ? `${trabajos.enRevision} en revisión · ${trabajos.porCorregir} por corregir`
              : 'Esperan revisión o ajuste'}
            a={trabajos?.porCorregir ? '/trabajos?vista=tablero&rapido=corregir' : '/trabajos?vista=lista&ver=revision'} />
          <DatoClave
            titulo="Mis pendientes"
            numero={trabajos && mias ? trabajos.mios + mias.length : undefined}
            icono="usuario"
            color="azul"
            nota={trabajos && mias
              ? `${trabajos.mios} ${plural(trabajos.mios, 'trabajo', 'trabajos')} · ${mias.length} ${plural(mias.length, 'solicitud', 'solicitudes')}`
              : 'Trabajos y solicitudes a su nombre'}
            a="/trabajos?vista=tablero&mias=1" />
        </div>
      )}

      {veTrabajos && !ve && (
        <div className="datos-clave">
          <DatoClave titulo="Trabajos en curso" numero={trabajos?.enCurso} icono="trabajos" color="violeta"
            nota="Por empezar o en producción" a="/trabajos?vista=tablero" />
          <DatoClave titulo="En revisión" numero={trabajos?.enRevision} icono="aprobar" color="ambar"
            nota="Esperan una decisión" a="/trabajos?vista=lista&ver=revision" />
          <DatoClave titulo="Por corregir" numero={trabajos?.porCorregir} icono="editar" color="rojo"
            nota="Volvieron con observaciones" a="/trabajos?vista=tablero&rapido=corregir" />
          <DatoClave titulo="Mis trabajos" numero={trabajos?.mios} icono="usuario" color="azul"
            nota="Abiertos en los que participo" a="/trabajos?vista=tablero&mias=1" />
        </div>
      )}

      {ve && !veTrabajos && (
        <div className="datos-clave">
          <DatoClave titulo="Por aprobar" numero={contar(...POR_APROBAR)} icono="reloj" color="ambar"
            nota="Esperan decisión" a="/solicitudes?vista=lista&ver=pendientes" />
          <DatoClave titulo="En producción" numero={contar('aprobado', 'en_produccion')} icono="produccion" color="violeta"
            nota="Aprobadas o en trabajo" a="/solicitudes?vista=tablero" />
          <DatoClave titulo="Por validar" numero={contar('por_validar')} icono="check" color="turquesa"
            nota="Esperan al solicitante" a="/solicitudes?vista=tablero" />
          <DatoClave titulo="Asignadas a mí" numero={mias?.length} icono="usuario" color="azul"
            nota="Abiertas a su nombre" a="/solicitudes?vista=tablero&mias=1" />
        </div>
      )}

      {mostrarGraficos && (
        <div className="panel-graficos" style={!(veTrabajos && ve) ? { gridTemplateColumns: '1fr' } : undefined}>
          {veTrabajos && trabajos && (
            <GraficoDona
              titulo="Pulso de producción"
              total={totalTrabajosAbiertos}
              etiquetaTotal={totalTrabajosAbiertos === 1 ? 'abierto' : 'abiertos'}
              segmentos={segmentosProduccion}
            />
          )}
          {ve && abiertas && (
            <GraficoBarras
              titulo="Panorama de solicitudes"
              total={totalSolicitudesAbiertas}
              barras={barrasSolicitudes}
            />
          )}
        </div>
      )}

      {ve && (
        <>
          {atrasadas.length > 0 && (
            <section className="tarjeta" style={{ borderColor: 'color-mix(in srgb, var(--rojo) 35%, var(--borde))' }}>
              <div className="titulo-seccion" style={{ marginBottom: '.5rem' }}>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '.4rem', color: 'var(--rojo)' }}>
                  <Icono nombre="alerta" tamano={18} />Atrasadas<span className="tenue"> · {atrasadas.length}</span>
                </h2>
                <Link to="/solicitudes?vista=tablero&rapido=atrasadas">Ver todas</Link>
              </div>
              <ul className="lista">
                {atrasadas.slice(0, 4).map(t => {
                  const f = (t.plazo_acordado ?? t.fecha_deseada)?.slice(0, 10) ?? null;
                  return (
                    <li key={t.id} className="lista-fila-rapida">
                      <Link to={`/solicitudes/${t.codigo}`} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                        <span style={{ minWidth: 0 }}>
                          <span className="lista-titulo" style={{ display: 'block', fontWeight: 600 }}>{t.titulo}</span>
                          <span className="tenue" style={{ fontSize: '.82rem' }}>{t.codigo} · {t.area}{t.asignado ? ` · ${t.asignado}` : ' · Sin asignar'}</span>
                        </span>
                        <Plazo fecha={f} texto={verFecha(f)} />
                      </Link>
                      <button type="button" className="boton-vista-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
                        onClick={() => setSeleccion({ tipo: 'ticket', codigo: t.codigo })}>
                        <Icono nombre="ojo" tamano={15} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div className="columnas">
            <ListaSolicitudes
              titulo={aprueba ? 'Esperan su aprobación' : 'Por aprobar'}
              tickets={porAprobar} verTodas="/solicitudes?vista=lista&ver=pendientes"
              vacio="No hay solicitudes esperando aprobación."
              alVistaRapida={codigo => setSeleccion({ tipo: 'ticket', codigo })} />
            <ListaSolicitudes
              titulo="Asignadas a mí" tickets={mias} verTodas="/solicitudes?vista=tablero&mias=1"
              vacio="No tiene solicitudes asignadas."
              alVistaRapida={codigo => setSeleccion({ tipo: 'ticket', codigo })} />
          </div>
        </>
      )}

      {!ve && !veTrabajos && (
        <section className="tarjeta">
          <Vacio titulo="Aún no hay módulos para su rol" icono={<Icono nombre="inicio" tamano={40} />}>
            Las opciones aparecerán aquí a medida que se habiliten.
          </Vacio>
        </section>
      )}

      <PanelRapido seleccion={seleccion} alCerrar={() => setSeleccion(null)} alCambiar={refrescarTodo} />
    </div>
  );
}

function DatoClave({ titulo, numero, nota, icono, color, a }: {
  titulo: string; numero: number | undefined; nota: string; icono: NombreIcono; color: string; a: string;
}) {
  return (
    <Link to={a} className={`dato-clave tono-${color}`}>
      <span className="dato-clave-cabecera">{titulo}<span className="punto"><Icono nombre={icono} tamano={17} /></span></span>
      <span className="dato-clave-numero"><Numero valor={numero} /></span>
      <span className="dato-clave-nota">{nota}</span>
    </Link>
  );
}

interface SegmentoDona { clave: string; etiqueta: string; valor: number; color: string; a: string }

function GraficoDona({ titulo, total, etiquetaTotal, segmentos }: {
  titulo: string; total: number; etiquetaTotal: string; segmentos: SegmentoDona[];
}) {
  const navegar = useNavigate();
  const [activo, setActivo] = useState<string | null>(null);
  const radio = 52;
  const circunferencia = 2 * Math.PI * radio;
  let acumulado = 0;

  const enfocado = segmentos.find(s => s.clave === activo) ?? null;
  const valorCentro = enfocado ? enfocado.valor : total;
  const pctCentro = enfocado && total > 0 ? `${Math.round((enfocado.valor / total) * 100)}%` : '';
  const textoCentro = enfocado ? enfocado.etiqueta : etiquetaTotal;

  return (
    <section className="tarjeta tarjeta-grafico" aria-label={titulo}>
      <div className="grafico-cabecera">
        <h2><Icono nombre="grafica" tamano={17} />{titulo}</h2>
        <span>{total} {total === 1 ? 'trabajo' : 'trabajos'}</span>
      </div>
      <div className="dona-layout">
        <div className="dona-caja" role="img" aria-label={segmentos.map(s => `${s.etiqueta}: ${s.valor}`).join(', ')}>
          <svg className="dona-svg" viewBox="0 0 136 136">
            <circle className="dona-pista" cx="68" cy="68" r={radio} />
            {total > 0 && segmentos.map(s => {
              if (s.valor <= 0) return null;
              const tramo = (s.valor / total) * circunferencia;
              const visible = Math.max(tramo - (segmentos.filter(x => x.valor > 0).length > 1 ? 3 : 0), 1);
              const offset = -acumulado;
              acumulado += tramo;
              const resaltado = activo === s.clave;
              const atenuado = activo !== null && !resaltado;
              return (
                <circle
                  key={s.clave}
                  className={`dona-segmento ${resaltado ? 'dona-segmento-activo' : ''} ${atenuado ? 'dona-segmento-tenue' : ''}`}
                  cx="68"
                  cy="68"
                  r={radio}
                  stroke={s.color}
                  strokeDasharray={`${visible} ${circunferencia}`}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setActivo(s.clave)}
                  onMouseLeave={() => setActivo(null)}
                  onClick={() => navegar(s.a)}
                />
              );
            })}
          </svg>
          <div className="dona-centro">
            <strong>{valorCentro}</strong>
            <span>{textoCentro}</span>
            {pctCentro && <small>{pctCentro}</small>}
          </div>
        </div>
        <div className="dona-leyenda">
          {segmentos.map(s => {
            const pct = total > 0 ? Math.round((s.valor / total) * 100) : 0;
            return (
              <Link key={s.clave} to={s.a}
                className={`dona-fila ${activo === s.clave ? 'dona-fila-activa' : ''}`}
                onMouseEnter={() => setActivo(s.clave)} onMouseLeave={() => setActivo(null)}
                onFocus={() => setActivo(s.clave)} onBlur={() => setActivo(null)}>
                <i className="punto-mini" style={{ background: s.color }} />
                <span className="dona-fila-nombre">{s.etiqueta}</span>
                <span className="dona-fila-valor">{s.valor}</span>
                <span className="dona-fila-pct">{pct}%</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

interface BarraEstado { etiqueta: string; valor: number; color: string; a: string }

function GraficoBarras({ titulo, total, barras }: { titulo: string; total: number; barras: BarraEstado[] }) {
  const maximo = Math.max(total, ...barras.map(b => b.valor), 1);
  return (
    <section className="tarjeta tarjeta-grafico" aria-label={titulo}>
      <div className="grafico-cabecera">
        <h2><Icono nombre="solicitudes" tamano={17} />{titulo}</h2>
        <span>{total} {total === 1 ? 'abierta' : 'abiertas'}</span>
      </div>
      <div className="barras-estado">
        {barras.map(b => {
          const pct = total > 0 ? Math.round((b.valor / total) * 100) : 0;
          const ancho = b.valor > 0 ? Math.max((b.valor / maximo) * 100, 4) : 0;
          return (
            <Link key={b.etiqueta} to={b.a} className="barra-item">
              <div className="barra-item-meta">
                <span className="barra-item-titulo">
                  <i className="punto-mini" style={{ background: b.color }} />
                  {b.etiqueta}
                </span>
                <span className="barra-item-cifra">
                  <strong>{b.valor}</strong>{total > 0 ? `(${pct}%)` : ''}
                </span>
              </div>
              <div className="barra-riel" aria-hidden="true">
                {ancho > 0 && <span className="barra-relleno" style={{ width: `${ancho}%`, background: b.color }} />}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function ListaSolicitudes({ titulo, tickets, verTodas, vacio, alVistaRapida }: {
  titulo: string; tickets: TicketResumen[] | null; verTodas: string; vacio: string;
  alVistaRapida: (codigo: string) => void;
}) {
  return (
    <section className="tarjeta">
      <div className="titulo-seccion" style={{ marginBottom: '.5rem' }}>
        <h2>{titulo}{!!tickets?.length && <span className="tenue"> · {tickets.length}</span>}</h2>
        <Link to={verTodas}>Ver todas</Link>
      </div>
      {tickets === null && <Esqueleto />}
      {tickets?.length === 0 && <Vacio alDia titulo="Todo al día" icono={<Icono nombre="check" tamano={36} />}>{vacio}</Vacio>}
      {!!tickets?.length && (
        <ul className="lista">
          {tickets.slice(0, 6).map(t => (
            <li key={t.id} className="lista-fila-rapida">
              <Link to={`/solicitudes/${t.codigo}`} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                <span style={{ minWidth: 0 }}>
                  <span className="lista-titulo" style={{ display: 'block', fontWeight: 600 }}>{t.titulo}</span>
                  <span className="tenue" style={{ fontSize: '.82rem' }}>{t.codigo} · {t.area} · {verFechaHora(t.creado_en)}</span>
                </span>
                <span className="botonera" style={{ flexWrap: 'nowrap' }}>
                  <Prioridad valor={t.prioridad} />
                  <EstadoEtiqueta estado={t.estado} texto={ESTADOS[t.estado] ?? t.estado} />
                </span>
              </Link>
              <button type="button" className="boton-vista-rapida" title="Vista rápida y acciones" aria-label={`Vista rápida de ${t.codigo}`}
                onClick={() => alVistaRapida(t.codigo)}>
                <Icono nombre="ojo" tamano={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
