import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, esAborto, mensajeDe } from '../services/api';
import { CANALES_DECISION, DECISIONES, ESTADOS, ESTADOS_TRABAJO, hoyISO, verFecha } from '../services/formato';
import { Avatar, EstadoEtiqueta, Esqueleto, Vacio } from '../components/Campo';
import { Cabecera, Resumen as LineaResumen, contar } from '../components/Cabecera';
import { Icono, type NombreIcono } from '../components/Icono';
import { useSesion } from '../services/sesion';
import { VistaEnvio, type SeleccionEnvio } from '../components/VistaEnvio';
import { verDuracion } from './Actividades';

// ---- Lo que devuelve el servidor (/api/reportes) ----
interface Persona { id: number; nombre: string; area: string | null; activo: boolean }
interface Totales {
  trabajos: { participa: number; responsable: number; terminados: number; descartados: number; abiertos: number };
  versiones: { enviadas: number; aprobadas: number; conCambios: number; enRevision: number; pasosRegistrados: number };
  decisiones: {
    total: number; aprobo: number; observo: number; rechazo: number; dePiezas: number; deSolicitudes: number;
    anotadasPorOtro: number; anotoDeOtros: number;
  };
  publicaciones: { total: number; porTipo: Record<string, number> };
  actividades: {
    realizadas: number; minutos: number; programadas: number; minutosProgramados: number; canceladas: number;
    porTipo: { tipo: string; color: string | null; cantidad: number; minutos: number }[];
  };
  solicitudes: { asignadas: number; cerradas: number; registradas: number };
}
interface FilaEquipo { persona: Persona; totales: Totales }
interface Equipo { desde: string; hasta: string; personas: FilaEquipo[] }
interface Detalle {
  desde: string; hasta: string; persona: Persona; totales: Totales;
  trabajos: {
    codigo: string; titulo: string; estado: string; etapa_actual: string | null; es_responsable: boolean;
    terminado_en_periodo: boolean; descartado_en_periodo: boolean;
  }[];
  versiones: { version_id: number; codigo: string; titulo: string; etapa: string; tipo_etapa: string; numero: number; estado: string; enviada_en: string }[];
  decisiones: {
    papel: 'decidio' | 'registro'; sobre: 'pieza' | 'solicitud'; version_id: number | null; comentario: string | null; codigo: string; titulo: string; etapa: string | null;
    numero: number | null; nivel: string | null; decision: string; canal: string; registrado_por_tercero: boolean;
    aprobador: string; registrado_por: string; decidido_en: string;
  }[];
  publicaciones: { codigo: string; titulo: string; tipo: string; canal: string; sede: string | null; cantidad: number | null; fecha: string; version_id: number | null; enlace: string | null }[];
  actividades: {
    id: number; titulo: string; fecha: string; estado: string; duracion_min: number | null; tipo: string; color: string | null;
    es_responsable: boolean; trabajo_codigo: string | null;
  }[];
  solicitudes: {
    papel: 'asignada' | 'registro'; codigo: string; titulo: string; estado: string; area: string | null; cerrada_en_periodo: boolean;
  }[];
}

// ---- Periodos ----
const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
/** Primer día del mes de esa fecha, corrido tantos meses. */
const inicioDeMes = (fecha: string, meses = 0) => {
  const d = new Date(`${fecha.slice(0, 8)}01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
};
const PERIODOS = { semana: 'Esta semana', mes: 'Este mes', trimestre: 'Últimos 3 meses', fechas: 'Elegir fechas' } as const;
type ClavePeriodo = keyof typeof PERIODOS;

function fechasDe(periodo: ClavePeriodo, desde: string | null, hasta: string | null) {
  const hoy = hoyISO();
  const finDeMes = sumarDias(inicioDeMes(hoy, 1), -1);
  if (periodo === 'semana') {
    const lunes = sumarDias(hoy, -((new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7));
    return { desde: lunes, hasta: sumarDias(lunes, 6) };
  }
  if (periodo === 'trimestre') return { desde: inicioDeMes(hoy, -2), hasta: finDeMes };
  if (periodo === 'fechas') return { desde: desde ?? inicioDeMes(hoy), hasta: hasta ?? hoy };
  return { desde: inicioDeMes(hoy), hasta: finDeMes };
}

const TIPOS_PUBLICACION: Record<string, string> = { publicado: 'Publicado', impreso: 'Impreso', entregado: 'Entregado', instalado: 'Instalado' };
const PLURAL_PUBLICACION: Record<string, [string, string]> = {
  publicado: ['publicado', 'publicados'], impreso: ['impreso', 'impresos'], entregado: ['entregado', 'entregados'], instalado: ['instalado', 'instalados'],
};
const ESTADOS_ACTIVIDAD: Record<string, string> = { realizada: 'Realizada', programada: 'Programada', cancelada: 'Cancelada' };
/** Resultado de una versión enviada, dicho como dato y no como falta. */
const RESULTADO_VERSION: Record<string, string> = { aprobada: 'Aprobada', observada: 'Le pidieron cambios', rechazada: 'Le pidieron rehacerla', enviada: 'En revisión', anulada: 'Anulada' };

/**
 * Lo que hizo cada persona en un periodo: trabajos, versiones, decisiones, publicaciones, horas y solicitudes.
 * Sale de lo que el sistema ya guarda al trabajar; no es la auditoría de cambios.
 */
export function Resumen() {
  const { usuario, puede } = useSesion();
  const veAlEquipo = puede('reporte.ver');
  const [params, setParams] = useSearchParams();
  const periodo = (params.get('periodo') ?? 'mes') in PERIODOS ? (params.get('periodo') ?? 'mes') as ClavePeriodo : 'mes';
  const { desde, hasta } = fechasDe(periodo, params.get('desde'), params.get('hasta'));
  // Quien no ve al equipo entra directo a su propio resumen
  const personaId = veAlEquipo ? Number(params.get('persona')) || null : usuario?.persona_id ?? null;

  const [personas, setPersonas] = useState<Persona[]>([]);
  const [equipo, setEquipo] = useState<Equipo | null>(null);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!veAlEquipo) return;
    const ctrl = new AbortController();
    api.get<{ personas: Persona[] }>('/reportes/personas', ctrl.signal).then(r => setPersonas(r.personas)).catch(() => {});
    return () => ctrl.abort();
  }, [veAlEquipo]);

  const fechasValidas = desde <= hasta;
  useEffect(() => {
    if (!fechasValidas) return;
    const ctrl = new AbortController();
    setError('');
    const rango = `desde=${desde}&hasta=${hasta}`;
    const pedido = personaId
      ? api.get<Detalle>(`/reportes/personas/${personaId}?${rango}`, ctrl.signal).then(d => { setDetalle(d); setEquipo(null); })
      : api.get<Equipo>(`/reportes/equipo?${rango}`, ctrl.signal).then(e => { setEquipo(e); setDetalle(null); });
    pedido.catch(e => { if (!esAborto(e)) { setError(mensajeDe(e)); setDetalle(null); setEquipo(null); } });
    return () => ctrl.abort();
  }, [personaId, desde, hasta, fechasValidas]);

  const cambiar = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor) p.set(clave, valor); else p.delete(clave);
    }
    setParams(p, { replace: true });
  };
  const elegirPeriodo = (clave: ClavePeriodo) =>
    cambiar({ periodo: clave === 'mes' ? null : clave, desde: clave === 'fechas' ? desde : null, hasta: clave === 'fechas' ? hasta : null });

  const cargando = fechasValidas && !error && (personaId ? detalle?.persona.id !== personaId : !equipo);

  return (
    <div className="pagina">
      <Cabecera icono="grafica" titulo={veAlEquipo ? 'Resumen del equipo' : 'Mi resumen'}>
        {veAlEquipo
          ? 'Lo que hizo cada persona: trabajos, versiones, aprobaciones, publicaciones y horas. Sale de lo que el sistema ya registra al trabajar.'
          : 'Lo que usted hizo en el periodo: trabajos, versiones, publicaciones y horas. Sale de lo que el sistema ya registra al trabajar.'}
      </Cabecera>

      <div className="barra-filtros">
        <div className="herramientas">
          <div className="pestanas" role="group" aria-label="Periodo">
            {(Object.keys(PERIODOS) as ClavePeriodo[]).map(clave => (
              <button key={clave} type="button" className={periodo === clave ? 'activa' : ''} aria-pressed={periodo === clave} onClick={() => elegirPeriodo(clave)}>
                {PERIODOS[clave]}
              </button>
            ))}
          </div>
          {veAlEquipo && (
            <select aria-label="Persona" value={personaId ?? ''} onChange={e => cambiar({ persona: e.target.value || null })} style={{ width: 'auto', maxWidth: '100%' }}>
              <option value="">Todo el equipo</option>
              {personas.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? '' : ' (inactiva)'}</option>)}
            </select>
          )}
        </div>
        {periodo === 'fechas' && (
          <div className="botonera filtros-rapidos">
            <label className="resumen-fecha">Desde
              <input type="date" value={desde} max={hasta} onChange={e => e.target.value && cambiar({ desde: e.target.value })} />
            </label>
            <label className="resumen-fecha">Hasta
              <input type="date" value={hasta} min={desde} onChange={e => e.target.value && cambiar({ hasta: e.target.value })} />
            </label>
          </div>
        )}
      </div>

      <LineaResumen partes={[`${verFecha(desde)} – ${verFecha(hasta)}`, personaId ? detalle?.persona.nombre : equipo && contar(equipo.personas.length, 'persona', 'personas')]} />

      {!fechasValidas && <p className="aviso aviso-error">La fecha final es anterior a la inicial.</p>}
      {error && <p className="aviso aviso-error">{error}</p>}
      {cargando && <div className="tarjeta"><Esqueleto lineas={6} /></div>}

      {!cargando && !personaId && equipo && <TablaEquipo equipo={equipo} abrir={id => cambiar({ persona: String(id) })} />}
      {!cargando && personaId && detalle && (
        <DetallePersona d={detalle} volver={veAlEquipo ? () => cambiar({ persona: null }) : undefined} />
      )}
    </div>
  );
}

/** Un número en la tabla del equipo: el cero se ve apagado para que resalte lo que sí hay. */
function Celda({ valor, texto }: { valor: number; texto?: string }) {
  return <td className={`celda-numero ${valor ? '' : 'tenue'}`}>{valor ? texto ?? valor : '0'}</td>;
}

function TablaEquipo({ equipo, abrir }: { equipo: Equipo; abrir: (personaId: number) => void }) {
  if (!equipo.personas.length) {
    return <div className="tarjeta"><Vacio titulo="Sin personas" icono={<Icono nombre="usuarios" tamano={36} />}>Todavía no hay cuentas registradas.</Vacio></div>;
  }
  return (
    <>
      <div className="tabla-envoltura">
        <table className="tabla tabla-resumen">
          <thead>
            <tr>
              <th>Persona</th>
              <th className="celda-numero" title="Trabajos en los que participó en el periodo">Trabajos</th>
              <th className="celda-numero" title="Trabajos que se publicaron o entregaron en el periodo">Terminados</th>
              <th className="celda-numero" title="Guiones, ediciones y diseños que envió">Versiones</th>
              <th className="celda-numero" title="Versiones a las que le pidieron cambios">Con cambios</th>
              <th className="celda-numero" title="Aprobaciones, observaciones y rechazos que dio">Decisiones</th>
              <th className="celda-numero" title="Publicaciones, impresiones, entregas e instalaciones que registró">Publicó</th>
              <th className="celda-numero" title="Horas de actividades realizadas">Horas</th>
            </tr>
          </thead>
          <tbody>
            {equipo.personas.map(({ persona, totales: t }) => (
              <tr key={persona.id} className={`fila-clic ${persona.activo ? '' : 'fila-inactiva'}`} onClick={() => abrir(persona.id)}>
                <td>
                  <span className="celda-persona">
                    <Avatar nombre={persona.nombre} chico />
                    <span style={{ minWidth: 0 }}>
                      <button type="button" className="boton-texto resumen-nombre" onClick={e => { e.stopPropagation(); abrir(persona.id); }}>{persona.nombre}</button>
                      <span className="tenue" style={{ display: 'block', fontSize: '.8rem' }}>{persona.area ?? 'Sin área'}{persona.activo ? '' : ' · inactiva'}</span>
                    </span>
                  </span>
                </td>
                <Celda valor={t.trabajos.participa} />
                <Celda valor={t.trabajos.terminados} />
                <Celda valor={t.versiones.enviadas} />
                <Celda valor={t.versiones.conCambios} />
                <Celda valor={t.decisiones.total} />
                <Celda valor={t.publicaciones.total} />
                <Celda valor={t.actividades.minutos} texto={verDuracion(t.actividades.minutos)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="campo-ayuda" style={{ margin: 0 }}>
        Elija una persona para ver el detalle. Los cambios pedidos y los descartes son parte normal del trabajo: se muestran como dato, no como falta.
      </p>
    </>
  );
}

function Dato({ titulo, numero, nota, icono, tono, a }: { titulo: string; numero: ReactNode; nota: string; icono: NombreIcono; tono: string; a: string }) {
  const ir = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(a)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <a href={`#${a}`} onClick={ir} className={`dato-clave tono-${tono}`}>
      <span className="dato-clave-cabecera">{titulo}<span className="punto"><Icono nombre={icono} tamano={17} /></span></span>
      <span className="dato-clave-numero">{numero}</span>
      <span className="dato-clave-nota">{nota}</span>
    </a>
  );
}

/** Junta solo las partes que tienen algo ("3 aprobadas · 1 con cambios"). */
const partes = (...lista: (string | false)[]) => lista.filter(Boolean).join(' · ');

function DetallePersona({ d, volver }: { d: Detalle; volver?: () => void }) {
  const t = d.totales;
  const versiones = d.versiones.filter(v => v.tipo_etapa === 'produccion');
  const pasos = d.versiones.filter(v => v.tipo_etapa !== 'produccion');
  const maxMin = Math.max(...t.actividades.porTipo.map(x => x.minutos), 1);
  const [viendo, setViendo] = useState<SeleccionEnvio | null>(null);
  /** Fila que al tocarla muestra lo enviado, y su botón para quien usa teclado. */
  const fila = (ver: SeleccionEnvio) => ({ className: 'fila-clic', onClick: () => setViendo(ver) });
  const ojo = (ver: SeleccionEnvio, que: string) => (
    <td className="celda-acciones" onClick={e => e.stopPropagation()}>
      <button type="button" className="boton-vista-rapida" title={que} aria-label={`${que}: ${ver.codigo}`} onClick={() => setViendo(ver)}>
        <Icono nombre="ojo" tamano={16} />
      </button>
    </td>
  );
  const sinNada = !d.trabajos.length && !d.versiones.length && !d.decisiones.length && !d.publicaciones.length && !d.actividades.length && !d.solicitudes.length;

  return (
    <>
      <section className="tarjeta resumen-persona">
        <Avatar nombre={d.persona.nombre} grande />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ margin: 0 }}>{d.persona.nombre}</h2>
          <span className="tenue">{d.persona.area ?? 'Sin área'}{d.persona.activo ? '' : ' · cuenta inactiva'}</span>
        </div>
        {volver && <button type="button" className="boton boton-chico boton-secundario" onClick={volver}><Icono nombre="atras" />Todo el equipo</button>}
      </section>

      {sinNada ? (
        <div className="tarjeta">
          <Vacio titulo="Sin movimiento en este periodo" icono={<Icono nombre="grafica" tamano={36} />}>
            No hay trabajos, versiones, decisiones ni actividades registradas entre esas fechas. Pruebe con un periodo más amplio.
          </Vacio>
        </div>
      ) : (
        <>
          <div className="datos-clave">
            <Dato a="resumen-trabajos" titulo="Trabajos" icono="trabajos" tono="azul" numero={t.trabajos.participa}
              nota={partes(contar(t.trabajos.terminados, 'terminado', 'terminados'), t.trabajos.abiertos > 0 && contar(t.trabajos.abiertos, 'abierto', 'abiertos'), t.trabajos.descartados > 0 && contar(t.trabajos.descartados, 'descartado', 'descartados'))} />
            <Dato a="resumen-versiones" titulo="Versiones enviadas" icono="guion" tono="violeta" numero={t.versiones.enviadas}
              nota={partes(contar(t.versiones.aprobadas, 'aprobada', 'aprobadas'), t.versiones.conCambios > 0 && `${t.versiones.conCambios} con cambios`, t.versiones.enRevision > 0 && `${t.versiones.enRevision} en revisión`)} />
            <Dato a="resumen-decisiones" titulo="Decisiones" icono="aprobar" tono="verde" numero={t.decisiones.total}
              nota={t.decisiones.total
                ? partes(t.decisiones.aprobo > 0 && `aprobó ${t.decisiones.aprobo}`, t.decisiones.observo > 0 && `observó ${t.decisiones.observo}`, t.decisiones.rechazo > 0 && `rechazó ${t.decisiones.rechazo}`)
                : t.decisiones.anotoDeOtros ? `Anotó ${t.decisiones.anotoDeOtros} de otras personas` : 'Aprobaciones y observaciones'} />
            <Dato a="resumen-publicaciones" titulo="Publicaciones y entregas" icono="megafono" tono="turquesa" numero={t.publicaciones.total}
              nota={Object.entries(t.publicaciones.porTipo).map(([tipo, n]) => contar(n, ...(PLURAL_PUBLICACION[tipo] ?? [tipo, tipo]))).join(' · ') || 'Lo que registró como publicado'} />
            <Dato a="resumen-actividades" titulo="Horas en actividades" icono="calendario" tono="ambar" numero={t.actividades.minutos ? verDuracion(t.actividades.minutos) : '0'}
              nota={partes(contar(t.actividades.realizadas, 'realizada', 'realizadas'), t.actividades.programadas > 0 && contar(t.actividades.programadas, 'programada', 'programadas'))} />
            <Dato a="resumen-solicitudes" titulo="Solicitudes a su cargo" icono="solicitudes" tono="rosa" numero={t.solicitudes.asignadas}
              nota={partes(contar(t.solicitudes.cerradas, 'cerrada', 'cerradas'), t.solicitudes.registradas > 0 && `registró ${t.solicitudes.registradas}`)} />
          </div>

          <Seccion id="resumen-trabajos" titulo="Trabajos en los que participó" total={d.trabajos.length} vacio="No participó en trabajos abiertos en este periodo."
            cabeceras={['Trabajo', 'Papel', 'Etapa', 'Estado', '']}
            filas={d.trabajos.map(x => { const ver: SeleccionEnvio = { de: 'trabajo', codigo: x.codigo, contexto: 'Lo último entregado en este trabajo' }; return (
              <tr key={x.codigo} {...fila(ver)}>
                <td><EnlaceTrabajo codigo={x.codigo} titulo={x.titulo} /></td>
                <td>{x.es_responsable ? 'Responsable' : 'Participa'}</td>
                <td className="tenue">{x.etapa_actual ?? '—'}</td>
                <td><EstadoEtiqueta estado={`t-${x.estado}`} texto={ESTADOS_TRABAJO[x.estado] ?? x.estado} /></td>
                {ojo(ver, 'Ver lo último entregado')}
              </tr>
            ); })} />

          <Seccion id="resumen-versiones" titulo="Versiones que envió" total={versiones.length} vacio="No envió guiones, ediciones ni diseños en este periodo."
            nota={pasos.length ? `Además registró ${contar(pasos.length, 'paso terminado', 'pasos terminados')} sin entregable (${[...new Set(pasos.map(p => p.etapa.toLowerCase()))].join(', ')}).` : undefined}
            cabeceras={['Fecha', 'Trabajo', 'Versión', 'Resultado', '']}
            filas={versiones.map(x => { const ver: SeleccionEnvio = { de: 'trabajo', codigo: x.codigo, versionId: x.version_id }; return (
              <tr key={x.version_id} {...fila(ver)}>
                <td className="celda-fecha">{verFecha(x.enviada_en)}</td>
                <td><EnlaceTrabajo codigo={x.codigo} titulo={x.titulo} /></td>
                <td>{x.etapa} · v{x.numero}</td>
                <td><EstadoEtiqueta estado={`v-${x.estado}`} texto={RESULTADO_VERSION[x.estado] ?? x.estado} /></td>
                {ojo(ver, 'Ver lo que envió')}
              </tr>
            ); })} />

          <Seccion id="resumen-decisiones" titulo="Decisiones que tomó o anotó" total={d.decisiones.length} vacio="No tomó ni anotó decisiones en este periodo."
            nota={t.decisiones.anotadasPorOtro || t.decisiones.anotoDeOtros
              ? partes(t.decisiones.anotadasPorOtro > 0 && `${contar(t.decisiones.anotadasPorOtro, 'decisión suya la anotó', 'decisiones suyas las anotó')} otra persona`, t.decisiones.anotoDeOtros > 0 && `Anotó ${contar(t.decisiones.anotoDeOtros, 'decisión', 'decisiones')} que le comunicaron otras personas`) + '. Solo cuentan como suyas las que decidió.'
              : undefined}
            cabeceras={['Fecha', 'Sobre', 'Qué revisó', 'Decisión', 'Cómo quedó registrada', '']}
            filas={d.decisiones.map((x, i) => { const ver: SeleccionEnvio = x.sobre === 'pieza' ? { de: 'trabajo', codigo: x.codigo, versionId: x.version_id } : { de: 'solicitud', codigo: x.codigo }; return (
              <tr key={`${x.codigo}-${x.decidido_en}-${i}`} {...fila(ver)}>
                <td className="celda-fecha">{verFecha(x.decidido_en)}</td>
                <td>{x.sobre === 'pieza' ? <EnlaceTrabajo codigo={x.codigo} titulo={x.titulo} /> : <EnlaceSolicitud codigo={x.codigo} titulo={x.titulo} />}</td>
                <td>{x.sobre === 'pieza' ? `${x.etapa} · v${x.numero}` : 'La solicitud'}{x.nivel && <span className="tenue" style={{ display: 'block', fontSize: '.8rem' }}>{x.nivel}</span>}</td>
                <td>
                  {x.papel === 'decidio'
                    ? <EstadoEtiqueta estado={x.decision === 'aprobado' ? 'v-aprobada' : 'v-observada'} texto={DECISIONES[x.decision] ?? x.decision} />
                    : <span className="tenue">{x.aprobador} {(DECISIONES[x.decision] ?? x.decision).toLowerCase()}</span>}
                </td>
                <td className="tenue">
                  {x.papel === 'registro' ? `La anotó ${CANALES_DECISION[x.canal] ? `(se lo dijeron ${CANALES_DECISION[x.canal]})` : 'en su nombre'}`
                    : x.registrado_por_tercero ? `${CANALES_DECISION[x.canal] ?? 'Fuera del sistema'}; la anotó ${x.registrado_por}`.replace(/^./, c => c.toUpperCase())
                      : 'En el sistema'}
                </td>
                {ojo(ver, x.sobre === 'pieza' ? 'Ver lo que revisó' : 'Ver el pedido')}
              </tr>
            ); })} />

          <Seccion id="resumen-publicaciones" titulo="Publicaciones y entregas que registró" total={d.publicaciones.length} vacio="No registró publicaciones ni entregas en este periodo."
            cabeceras={['Fecha', 'Trabajo', 'Qué', 'Dónde', '']}
            filas={d.publicaciones.map((x, i) => { const ver: SeleccionEnvio = { de: 'trabajo', codigo: x.codigo, versionId: x.version_id, enlace: x.enlace, contexto: `${TIPOS_PUBLICACION[x.tipo] ?? x.tipo} · ${x.canal}${x.sede ? ` · ${x.sede}` : ''} · ${verFecha(x.fecha)}` }; return (
              <tr key={`${x.codigo}-${x.fecha}-${i}`} {...fila(ver)}>
                <td className="celda-fecha">{verFecha(x.fecha)}</td>
                <td><EnlaceTrabajo codigo={x.codigo} titulo={x.titulo} /></td>
                <td>{TIPOS_PUBLICACION[x.tipo] ?? x.tipo}{x.cantidad ? ` · ${x.cantidad} und.` : ''}</td>
                <td className="tenue">{x.canal}{x.sede ? ` · ${x.sede}` : ''}</td>
                {ojo(ver, 'Ver lo que se publicó')}
              </tr>
            ); })} />

          <Seccion id="resumen-actividades" titulo="Actividades" total={d.actividades.length} vacio="No tiene actividades en este periodo."
            antes={t.actividades.porTipo.length > 0 && (
              <ul className="resumen-tipos">
                {t.actividades.porTipo.map(x => (
                  <li key={x.tipo}>
                    <span className="resumen-tipo-nombre"><span className="punto-mini" style={{ background: x.color ?? 'var(--borde-fuerte)' }} />{x.tipo}</span>
                    <div className="barra-horas"><span className="barra-horas-hechas" style={{ width: `${(x.minutos / maxMin) * 100}%`, background: x.color ?? undefined }} /></div>
                    <span className="resumen-tipo-valor"><strong>{verDuracion(x.minutos)}</strong> · {x.cantidad}</span>
                  </li>
                ))}
              </ul>
            )}
            nota="Cuando una actividad la hacen varios, las horas cuentan para cada persona que participó."
            cabeceras={['Fecha', 'Actividad', 'Tipo', 'Duración', 'Estado']}
            filas={d.actividades.map(x => (
              <tr key={x.id}>
                <td className="celda-fecha">{verFecha(x.fecha)}</td>
                <td>
                  <strong style={{ fontWeight: 600 }}>{x.titulo}</strong>
                  <span className="tenue" style={{ display: 'block', fontSize: '.8rem' }}>
                    {x.es_responsable ? 'La llevó' : 'Participó'}{x.trabajo_codigo && <> · <Link to={`/trabajos/${x.trabajo_codigo}`}>{x.trabajo_codigo}</Link></>}
                  </span>
                </td>
                <td>{x.tipo}</td>
                <td>{verDuracion(x.duracion_min)}</td>
                <td className={x.estado === 'realizada' ? '' : 'tenue'}>{ESTADOS_ACTIVIDAD[x.estado] ?? x.estado}</td>
              </tr>
            ))} />

          <Seccion id="resumen-solicitudes" titulo="Solicitudes" total={d.solicitudes.length} vacio="No tuvo solicitudes a su cargo en este periodo."
            cabeceras={['Solicitud', 'Área que pidió', 'Papel', 'Estado', '']}
            filas={d.solicitudes.map(x => { const ver: SeleccionEnvio = { de: 'solicitud', codigo: x.codigo }; return (
              <tr key={`${x.codigo}-${x.papel}`} {...fila(ver)}>
                <td><EnlaceSolicitud codigo={x.codigo} titulo={x.titulo} /></td>
                <td className="tenue">{x.area ?? '—'}</td>
                <td>{x.papel === 'asignada' ? 'A su cargo' : 'La registró'}</td>
                <td><EstadoEtiqueta estado={x.estado} texto={ESTADOS[x.estado] ?? x.estado} /></td>
                {ojo(ver, 'Ver el pedido')}
              </tr>
            ); })} />
          <p className="campo-ayuda" style={{ margin: 0 }}>Toque una fila para ver lo que se envió, sin salir de esta pantalla.</p>
        </>
      )}
      <VistaEnvio seleccion={viendo} alCerrar={() => setViendo(null)} />
    </>
  );
}

function EnlaceTrabajo({ codigo, titulo }: { codigo: string; titulo: string }) {
  return (
    <Link to={`/trabajos/${codigo}`} className="resumen-enlace" onClick={e => e.stopPropagation()}>
      <span className="codigo">{codigo}</span>
      <span>{titulo}</span>
    </Link>
  );
}
function EnlaceSolicitud({ codigo, titulo }: { codigo: string; titulo: string }) {
  return (
    <Link to={`/solicitudes/${codigo}`} className="resumen-enlace" onClick={e => e.stopPropagation()}>
      <span className="codigo">{codigo}</span>
      <span>{titulo}</span>
    </Link>
  );
}

const VISIBLES = 8;

/** Una parte del detalle: título con su total, la tabla (las primeras filas y un "ver todas") y una nota. */
function Seccion({ id, titulo, total, vacio, cabeceras, filas, nota, antes }: {
  id: string; titulo: string; total: number; vacio: string; cabeceras: string[]; filas: ReactNode[]; nota?: string; antes?: ReactNode;
}) {
  const [todas, setTodas] = useState(false);
  return (
    <section className="tarjeta resumen-seccion" id={id}>
      <div className="titulo-seccion" style={{ marginBottom: '.65rem' }}>
        <h2>{titulo}</h2>
        <span className="cuenta">{total}</span>
      </div>
      {antes}
      {filas.length === 0 ? <p className="tenue" style={{ margin: 0 }}>{vacio}</p> : (
        <div className="tabla-envoltura" style={{ boxShadow: 'none' }}>
          <table className="tabla">
            <thead><tr>{cabeceras.map((c, i) => <th key={i} aria-label={c ? undefined : 'Ver'}>{c}</th>)}</tr></thead>
            <tbody>{todas ? filas : filas.slice(0, VISIBLES)}</tbody>
          </table>
        </div>
      )}
      {filas.length > VISIBLES && (
        <button type="button" className="boton-texto" style={{ marginTop: '.6rem' }} onClick={() => setTodas(v => !v)}>
          {todas ? 'Ver menos' : `Ver las ${filas.length}`}
        </button>
      )}
      {nota && <p className="campo-ayuda" style={{ margin: '.6rem 0 0' }}>{nota}</p>}
    </section>
  );
}
