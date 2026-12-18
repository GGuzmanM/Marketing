import type { Consulta } from '../config/db.js';
import type { EstadoTrabajo, EstadoVersion, TipoEtapa } from './trabajo.model.js';

/**
 * Lo que hizo cada persona en un periodo, leído de lo que el sistema ya guarda al trabajar
 * (trabajos, versiones, decisiones, publicaciones, actividades y solicitudes).
 * Cada consulta devuelve una fila por persona y hecho: con `personaId` se pide el detalle de una
 * persona y con null el de todo el equipo, así los totales del equipo y el detalle salen de lo mismo.
 */

const NOMBRE = (alias: string) => `trim(${alias}.nombres || ' ' || ${alias}.apellidos)`;
/** Fecha en Lima de un momento guardado con zona horaria. */
const DIA = (columna: string) => `(${columna} at time zone 'America/Lima')::date`;

/** Quien consulta participa del trabajo `t` (para lo confidencial). */
const PARTICIPA = (param: string) => `(t.responsable_persona_id = ${param}
   or exists (select 1 from flujo.trabajo_etapa pe_ where pe_.trabajo_id = t.id and pe_.responsable_persona_id = ${param})
   or exists (select 1 from flujo.trabajo_participante pp_ where pp_.trabajo_id = t.id and pp_.persona_id = ${param}))`;
/** El trabajo `t` se puede mostrar a quien consulta. */
const TRABAJO_VISIBLE = (ve: string, persona: string) => `(not t.confidencial or ${ve}::boolean or ${PARTICIPA(persona)})`;

/** Quién consulta: lo confidencial solo aparece si tiene el permiso o si participa. */
export interface Acceso { veConfidencial: boolean; personaId: number; usuarioId: number }
export interface Periodo { desde: string; hasta: string }

export interface PersonaReporte { id: number; nombre: string; area: string | null; activo: boolean }

/** Personas con cuenta en el sistema (las que pueden haber hecho algo en él). */
export async function personas(c: Consulta) {
  const { rows } = await c.query<PersonaReporte>(
    `select p.id, ${NOMBRE('p')} as nombre, a.nombre as area, (p.activo and u.activo) as activo
       from seg.persona p
       join seg.usuario u on u.persona_id = p.id
       left join cat.area a on a.id = p.area_id
      order by (p.activo and u.activo) desc, a.orden nulls last, 2`,
  );
  return rows;
}

export interface FilaTrabajo {
  persona_id: number;
  codigo: string;
  titulo: string;
  estado: EstadoTrabajo;
  prioridad: string;
  etapa_actual: string | null;
  es_responsable: boolean;
  creado_en: Date;
  cerrado_en: Date | null;
  terminado_en_periodo: boolean;
  descartado_en_periodo: boolean;
}

/** Trabajos en los que la persona participó y que estuvieron abiertos en algún momento del periodo. */
export async function trabajos(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaTrabajo>(
    `select pp.persona_id, t.codigo, t.titulo, t.estado, t.prioridad, ea.nombre as etapa_actual,
            (t.responsable_persona_id = pp.persona_id) as es_responsable, t.creado_en, t.cerrado_en,
            (t.estado <> 'descartado' and t.cerrado_en is not null and ${DIA('t.cerrado_en')} between $2::date and $3::date) as terminado_en_periodo,
            (t.estado = 'descartado' and ${DIA('t.descartado_en')} between $2::date and $3::date) as descartado_en_periodo
       from flujo.trabajo t
       join lateral (
         select t.responsable_persona_id as persona_id
         union select te.responsable_persona_id from flujo.trabajo_etapa te where te.trabajo_id = t.id and te.responsable_persona_id is not null
         union select tp.persona_id from flujo.trabajo_participante tp where tp.trabajo_id = t.id
       ) pp on true
       left join flujo.trabajo_etapa ea on ea.id = t.etapa_actual_id
      where ($1::bigint is null or pp.persona_id = $1)
        and ${DIA('t.creado_en')} <= $3::date
        and (t.cerrado_en is null or ${DIA('t.cerrado_en')} >= $2::date)
        and ${TRABAJO_VISIBLE('$4', '$5')}
      order by t.creado_en desc, t.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId],
  );
  return rows;
}

export interface FilaVersion {
  persona_id: number;
  /** Para abrir lo que envió (archivos, guion) desde la ficha del trabajo */
  version_id: number;
  codigo: string;
  titulo: string;
  etapa: string;
  tipo_etapa: TipoEtapa;
  numero: number;
  estado: EstadoVersion;
  enviada_en: Date;
}

/** Lo que la persona envió o dejó terminado en una etapa (la etapa de publicación va aparte). */
export async function versiones(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaVersion>(
    `select u.persona_id, v.id as version_id, t.codigo, t.titulo, te.nombre as etapa, pe.tipo as tipo_etapa, v.numero, v.estado, v.enviada_en
       from flujo.etapa_version v
       join seg.usuario u on u.id = v.enviada_por
       join flujo.trabajo_etapa te on te.id = v.trabajo_etapa_id
       join flujo.plantilla_etapa pe on pe.id = te.plantilla_etapa_id
       join flujo.trabajo t on t.id = te.trabajo_id
      where ($1::bigint is null or u.persona_id = $1)
        and v.enviada_en is not null and ${DIA('v.enviada_en')} between $2::date and $3::date
        and pe.tipo <> 'publicacion'
        and ${TRABAJO_VISIBLE('$4', '$5')}
      order by v.enviada_en desc, v.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId],
  );
  return rows;
}

export interface FilaDecision {
  persona_id: number;
  /** 'decidio': la decisión es suya. 'registro': anotó la decisión que otra persona le comunicó. */
  papel: 'decidio' | 'registro';
  sobre: 'pieza' | 'solicitud';
  /** Versión que se revisó (null si la decisión fue sobre una solicitud) */
  version_id: number | null;
  comentario: string | null;
  codigo: string;
  titulo: string;
  etapa: string | null;
  numero: number | null;
  nivel: string | null;
  decision: 'aprobado' | 'observado' | 'rechazado';
  canal: string;
  registrado_por_tercero: boolean;
  aprobador: string;
  registrado_por: string;
  decidido_en: Date;
}

/** Decisiones sobre piezas y solicitudes: las que tomó y las que registró en nombre de otra persona. */
export async function decisiones(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaDecision>(
    `select pp.persona_id, pp.papel,
            case when ap.ticket_id is not null then 'solicitud' else 'pieza' end as sobre,
            v.id as version_id, ap.comentario,
            coalesce(t.codigo, tk.codigo) as codigo, coalesce(t.titulo, tk.titulo) as titulo,
            te.nombre as etapa, v.numero, pn.nombre as nivel, ap.decision, ap.canal, ap.registrado_por_tercero,
            ${NOMBRE('pa')} as aprobador, ${NOMBRE('pr')} as registrado_por, ap.decidido_en
       from flujo.aprobacion ap
       join seg.persona pa on pa.id = ap.aprobador_persona_id
       join seg.usuario ur on ur.id = ap.registrado_por
       join seg.persona pr on pr.id = ur.persona_id
       join lateral (
         select ap.aprobador_persona_id as persona_id, 'decidio'::text as papel
         union all
         select ur.persona_id, 'registro' where ap.registrado_por_tercero and ur.persona_id <> ap.aprobador_persona_id
       ) pp on true
       left join flujo.etapa_version v on v.id = ap.etapa_version_id
       left join flujo.trabajo_etapa te on te.id = v.trabajo_etapa_id
       left join flujo.trabajo t on t.id = te.trabajo_id
       left join flujo.plantilla_nivel pn on pn.id = ap.plantilla_nivel_id
       left join tic.ticket tk on tk.id = ap.ticket_id
      where ($1::bigint is null or pp.persona_id = $1)
        and ${DIA('ap.decidido_en')} between $2::date and $3::date
        and (t.id is null or ${TRABAJO_VISIBLE('$4', '$5')})
        and (tk.id is null or not tk.confidencial or $4::boolean or tk.asignado_persona_id = $5)
      order by ap.decidido_en desc, ap.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId],
  );
  return rows;
}

export interface FilaPublicacion {
  persona_id: number;
  codigo: string;
  titulo: string;
  tipo: string;
  canal: string;
  sede: string | null;
  cantidad: number | null;
  fecha: string;
  /** Versión publicada, si se indicó al registrar */
  version_id: number | null;
  enlace: string | null;
  notas: string | null;
}

/** Publicaciones, impresiones, entregas e instalaciones que la persona registró. */
export async function publicaciones(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaPublicacion>(
    `select u.persona_id, t.codigo, t.titulo, pu.tipo, ca.nombre as canal, s.nombre as sede, pu.cantidad,
            to_char(${DIA('pu.publicado_en')}, 'YYYY-MM-DD') as fecha, pu.etapa_version_id as version_id, pu.enlace, pu.notas
       from pub.publicacion pu
       join seg.usuario u on u.id = pu.creado_por
       join flujo.trabajo t on t.id = pu.trabajo_id
       join cat.canal ca on ca.id = pu.canal_id
       left join cat.sede s on s.id = pu.sede_id
      where ($1::bigint is null or u.persona_id = $1)
        and ${DIA('pu.publicado_en')} between $2::date and $3::date
        and ${TRABAJO_VISIBLE('$4', '$5')}
      order by pu.publicado_en desc, pu.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId],
  );
  return rows;
}

export interface FilaActividad {
  persona_id: number;
  id: number;
  titulo: string;
  fecha: string;
  estado: 'programada' | 'realizada' | 'cancelada';
  duracion_min: number | null;
  tipo: string;
  color: string | null;
  es_responsable: boolean;
  trabajo_codigo: string | null;
}

/** Actividades que llevó o en las que participó (las horas cuentan para cada persona que estuvo). */
export async function actividades(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaActividad>(
    `select pp.persona_id, ac.id, ac.titulo, to_char(ac.fecha, 'YYYY-MM-DD') as fecha, ac.estado, ac.duracion_min,
            ta.nombre as tipo, ta.color, (ac.responsable_persona_id = pp.persona_id) as es_responsable, t.codigo as trabajo_codigo
       from ops.actividad ac
       join cat.tipo_actividad ta on ta.id = ac.tipo_actividad_id
       join lateral (
         select ac.responsable_persona_id as persona_id
         union select x.persona_id from ops.actividad_participante x where x.actividad_id = ac.id and x.persona_id is not null
       ) pp on true
       left join flujo.trabajo t on t.id = ac.trabajo_id
      where ($1::bigint is null or pp.persona_id = $1)
        and ac.fecha between $2::date and $3::date
        and (not ac.confidencial or $4::boolean or ac.creado_por = $6 or ac.responsable_persona_id = $5
             or exists (select 1 from ops.actividad_participante y where y.actividad_id = ac.id and y.persona_id = $5))
      order by ac.fecha desc, ac.hora_inicio desc nulls last, ac.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId, a.usuarioId],
  );
  return rows;
}

export interface FilaSolicitud {
  persona_id: number;
  /** 'asignada': la tuvo a su cargo. 'registro': la anotó en el sistema por un pedido verbal o interno. */
  papel: 'asignada' | 'registro';
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  area: string | null;
  resultado_cierre: string | null;
  creado_en: Date;
  cerrado_en: Date | null;
  cerrada_en_periodo: boolean;
}

/** Solicitudes que tuvo asignadas en el periodo y las que registró a nombre de un área. */
export async function solicitudes(c: Consulta, personaId: number | null, p: Periodo, a: Acceso) {
  const { rows } = await c.query<FilaSolicitud>(
    `select pp.persona_id, pp.papel, tk.codigo, tk.titulo, tk.estado, tk.prioridad, ar.nombre as area, tk.resultado_cierre,
            tk.creado_en, tk.cerrado_en,
            (tk.cerrado_en is not null and ${DIA('tk.cerrado_en')} between $2::date and $3::date) as cerrada_en_periodo
       from tic.ticket tk
       left join seg.usuario uc on uc.id = tk.creado_por
       join lateral (
         select tk.asignado_persona_id as persona_id, 'asignada'::text as papel
          where tk.asignado_persona_id is not null
            and ${DIA('tk.creado_en')} <= $3::date and (tk.cerrado_en is null or ${DIA('tk.cerrado_en')} >= $2::date)
         union all
         select uc.persona_id, 'registro'
          where uc.persona_id is not null and ${DIA('tk.creado_en')} between $2::date and $3::date
       ) pp on true
       left join cat.area ar on ar.id = tk.solicitante_area_id
      where ($1::bigint is null or pp.persona_id = $1)
        and (not tk.confidencial or $4::boolean or tk.asignado_persona_id = $5)
      order by tk.creado_en desc, tk.id desc`,
    [personaId, p.desde, p.hasta, a.veConfidencial, a.personaId],
  );
  return rows;
}
