import type { Consulta } from '../config/db.js';
import { escaparLike } from '../utils/validacion.js';

export type EstadoTrabajo =
  | 'pendiente' | 'en_curso' | 'en_revision' | 'por_corregir' | 'aprobado'
  | 'publicado' | 'entregado' | 'en_pausa' | 'descartado';
export type EstadoEtapa = 'pendiente' | 'en_curso' | 'en_revision' | 'por_corregir' | 'aprobada' | 'omitida' | 'descartada';
export type EstadoVersion = 'borrador' | 'enviada' | 'aprobada' | 'observada' | 'rechazada' | 'anulada';
export type TipoEtapa = 'produccion' | 'registro' | 'publicacion';

const NOMBRE = (alias: string) => `trim(${alias}.nombres || ' ' || ${alias}.apellidos)`;
/** La persona participa del trabajo: responsable, responsable de una etapa o implicada. */
const PARTICIPA = (param: string) => `(t.responsable_persona_id = ${param}
   or exists (select 1 from flujo.trabajo_etapa pe_ where pe_.trabajo_id = t.id and pe_.responsable_persona_id = ${param})
   or exists (select 1 from flujo.trabajo_participante pp_ where pp_.trabajo_id = t.id and pp_.persona_id = ${param}))`;

/** Nombres de quienes trabajan en la pieza además del responsable: implicados y responsables de alguna etapa (por índice, sin escanear seg.persona). */
const EQUIPO = `(select coalesce(json_agg(q.nombre order by q.nombre), '[]'::json) from (
     select distinct trim(x.nombres || ' ' || x.apellidos) as nombre
       from (
         select tp_.persona_id from flujo.trabajo_participante tp_ where tp_.trabajo_id = t.id
         union
         select te_.responsable_persona_id from flujo.trabajo_etapa te_ where te_.trabajo_id = t.id and te_.responsable_persona_id is not null
       ) ids
       join seg.persona x on x.id = ids.persona_id
      where x.id <> t.responsable_persona_id) q)`;

// ---------------------------------------------------------------------
// Plantillas (lectura)
// ---------------------------------------------------------------------
export interface Nivel {
  id: number;
  plantilla_etapa_id: number;
  nivel: number;
  nombre: string;
  tipo_aprobador: 'rol' | 'solicitante';
  rol: string | null;
  rol_nombre: string | null;
  rol_alterno: string | null;
  rol_alterno_nombre: string | null;
  permite_autoaprobacion: boolean;
  permite_registro_tercero: boolean;
}

export async function niveles(c: Consulta, plantillaId: number | null) {
  const { rows } = await c.query<Nivel>(
    `select n.id, n.plantilla_etapa_id, n.nivel, n.nombre, n.tipo_aprobador,
            ra.codigo as rol, ra.nombre as rol_nombre, rb.codigo as rol_alterno, rb.nombre as rol_alterno_nombre,
            n.permite_autoaprobacion, n.permite_registro_tercero
       from flujo.plantilla_nivel n
       join flujo.plantilla_etapa pe on pe.id = n.plantilla_etapa_id
       left join seg.rol ra on ra.id = n.rol_aprobador_id
       left join seg.rol rb on rb.id = n.rol_alterno_id
      where ($1::bigint is null or pe.plantilla_id = $1)
      order by n.plantilla_etapa_id, n.nivel`,
    [plantillaId],
  );
  return rows;
}

export interface PlantillaEtapa {
  id: number; plantilla_id: number; orden: number; codigo: string; nombre: string; tipo: TipoEtapa;
  requiere_archivo: boolean; permite_texto: boolean; permite_enlace: boolean; opcional: boolean;
}

export async function plantillas(c: Consulta, soloActivas = true) {
  const p = await c.query<{ id: number; codigo: string; nombre: string; area_id: number; area: string; grupos_pieza: string[]; descripcion: string | null; activo: boolean }>(
    `select p.id, p.codigo, p.nombre, p.area_id, a.nombre as area, p.grupos_pieza, p.descripcion, p.activo
       from flujo.plantilla p join cat.area a on a.id = p.area_id
      where (not $1::boolean or (p.activo and a.activo)) order by a.orden, p.nombre`,
    [soloActivas],
  );
  const e = await c.query<PlantillaEtapa>(
    `select id, plantilla_id, orden, codigo, nombre, tipo, requiere_archivo, permite_texto, permite_enlace, opcional
       from flujo.plantilla_etapa order by plantilla_id, orden`,
  );
  const n = await niveles(c, null);
  return p.rows.map(pl => ({
    ...pl,
    etapas: e.rows.filter(x => x.plantilla_id === pl.id).map(x => ({ ...x, niveles: n.filter(y => y.plantilla_etapa_id === x.id) })),
  }));
}

// ---------------------------------------------------------------------
// Trabajos
// ---------------------------------------------------------------------
export interface TrabajoResumen {
  id: number;
  codigo: string;
  titulo: string;
  estado: EstadoTrabajo;
  prioridad: string;
  area_id: number;
  area: string;
  plantilla: string;
  tipo_pieza: string | null;
  responsable_persona_id: number;
  responsable: string;
  fecha_compromiso: string | null;
  confidencial: boolean;
  usa_ia: boolean;
  ticket_codigo: string | null;
  etapa_actual: string | null;
  etapa_orden: number | null;
  etapas_total: number;
  /** Quienes participan además del responsable */
  equipo: string[];
  creado_en: Date;
  actualizado_en: Date;
}

export interface TrabajoDetalle extends TrabajoResumen {
  descripcion: string | null;
  datos: Record<string, string>;
  plantilla_id: number;
  tipo_pieza_id: number | null;
  tipo_pieza_grupo: string | null;
  ticket_id: number | null;
  ticket_titulo: string | null;
  ticket_estado: string | null;
  solicitante_nombre: string | null;
  solicitante_persona_id: number | null;
  solicitante_area_id: number | null;
  fecha_inicio: string | null;
  cerrado_en: Date | null;
  etapa_actual_id: number | null;
  version_final_id: number | null;
  descarte_motivo: string | null;
  descarte_detalle: string | null;
}

const SELECT_RESUMEN = `
  select t.id, t.codigo, t.titulo, t.estado, t.prioridad, t.area_id, a.nombre as area, pl.nombre as plantilla,
         tp.nombre as tipo_pieza, t.responsable_persona_id, ${NOMBRE('p')} as responsable, t.fecha_compromiso,
         t.confidencial, t.usa_ia, tk.codigo as ticket_codigo, ea.nombre as etapa_actual, ea.orden as etapa_orden,
         (select count(*)::int from flujo.trabajo_etapa x where x.trabajo_id = t.id) as etapas_total,
         ${EQUIPO} as equipo,
         t.creado_en, t.actualizado_en /*extra*/
    from flujo.trabajo t
    join cat.area a on a.id = t.area_id
    join flujo.plantilla pl on pl.id = t.plantilla_id
    join seg.persona p on p.id = t.responsable_persona_id
    left join cat.tipo_pieza tp on tp.id = t.tipo_pieza_id
    left join tic.ticket tk on tk.id = t.ticket_id
    left join flujo.trabajo_etapa ea on ea.id = t.etapa_actual_id`;

export async function listar(
  c: Consulta,
  f: { estados?: string[]; texto?: string; participa?: number; ticketId?: number; verConfidenciales: boolean; personaId: number; limite: number },
) {
  const patron = f.texto ? `%${escaparLike(f.texto)}%` : null;
  const { rows } = await c.query<TrabajoResumen>(
    `${SELECT_RESUMEN}
      where ($1::text[] is null or t.estado = any($1))
        and ($2::text is null or t.codigo ilike $2 escape '\\' or t.titulo ilike $2 escape '\\')
        and ($3::bigint is null or ${PARTICIPA('$3')})
        and ($4::bigint is null or t.ticket_id = $4)
        and (not t.confidencial or $5::boolean or ${PARTICIPA('$6')})
      order by case t.prioridad when 'urgente' then 0 when 'alta' then 1 else 2 end,
               t.fecha_compromiso nulls last, t.creado_en desc
      limit $7`,
    [f.estados?.length ? f.estados : null, patron, f.participa ?? null, f.ticketId ?? null,
      f.verConfidenciales, f.personaId, f.limite],
  );
  return rows;
}

export async function buscarPorCodigo(c: Consulta, codigo: string, bloquear = false) {
  const { rows } = await c.query<TrabajoDetalle>(
    `${SELECT_RESUMEN.replace('/*extra*/', `, t.descripcion, t.datos, t.plantilla_id, t.tipo_pieza_id, tp.grupo as tipo_pieza_grupo,
         t.ticket_id, tk.titulo as ticket_titulo, tk.estado as ticket_estado, tk.solicitante_nombre, tk.solicitante_persona_id, tk.solicitante_area_id,
         t.fecha_inicio, t.cerrado_en, t.etapa_actual_id, t.version_final_id,
         (select m.nombre from cat.motivo m where m.id = t.descarte_motivo_id) as descarte_motivo, t.descarte_detalle`)}
      where t.codigo = upper($1)
      ${bloquear ? 'for update of t' : ''}`,
    [codigo],
  );
  return rows[0] ?? null;
}

/** Trabajos de una solicitud: cuántos siguen abiertos y cuántos terminaron (sin contar los descartados). */
export async function resumenDeSolicitud(c: Consulta, ticketId: number) {
  const { rows } = await c.query<{ abiertos: number; terminados: number }>(
    `select count(*) filter (where estado not in ('aprobado', 'publicado', 'entregado', 'descartado'))::int as abiertos,
            count(*) filter (where estado in ('aprobado', 'publicado', 'entregado'))::int as terminados
       from flujo.trabajo where ticket_id = $1`,
    [ticketId],
  );
  return rows[0];
}

export async function participa(c: Consulta, trabajoId: number, personaId: number) {
  const { rows } = await c.query(`select 1 from flujo.trabajo t where t.id = $1 and ${PARTICIPA('$2')}`, [trabajoId, personaId]);
  return rows.length > 0;
}

export interface NuevoTrabajo {
  ticketId: number | null;
  plantillaId: number;
  areaId: number;
  tipoPiezaId: number | null;
  titulo: string;
  descripcion: string | null;
  datos: Record<string, string>;
  responsablePersonaId: number;
  prioridad: string;
  fechaCompromiso: string | null;
  usaIa: boolean;
  confidencial: boolean;
}

/** Crea el trabajo y copia las etapas de su plantilla. */
export async function crear(c: Consulta, t: NuevoTrabajo) {
  const { rows } = await c.query<{ id: number; codigo: string }>(
    `insert into flujo.trabajo (ticket_id, plantilla_id, area_id, tipo_pieza_id, titulo, descripcion, datos,
        responsable_persona_id, prioridad, fecha_compromiso, usa_ia, confidencial)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::date, $11, $12)
     returning id, codigo`,
    [t.ticketId, t.plantillaId, t.areaId, t.tipoPiezaId, t.titulo, t.descripcion, JSON.stringify(t.datos),
      t.responsablePersonaId, t.prioridad, t.fechaCompromiso, t.usaIa, t.confidencial],
  );
  await c.query(
    `insert into flujo.trabajo_etapa (trabajo_id, plantilla_etapa_id, orden, nombre, responsable_persona_id, horas_estimadas)
     select $1, pe.id, pe.orden, pe.nombre, $3, pe.horas_estimadas
       from flujo.plantilla_etapa pe where pe.plantilla_id = $2 order by pe.orden`,
    [rows[0].id, t.plantillaId, t.responsablePersonaId],
  );
  const primera = await c.query<{ id: number }>(
    'select id from flujo.trabajo_etapa where trabajo_id = $1 order by orden limit 1', [rows[0].id]);
  if (primera.rows.length) {
    await c.query('update flujo.trabajo set etapa_actual_id = $2 where id = $1', [rows[0].id, primera.rows[0].id]);
  }
  return rows[0];
}

const AHORA = 'now';
const COLUMNAS: Record<string, Set<string>> = {
  'flujo.trabajo': new Set(['estado', 'titulo', 'descripcion', 'datos', 'tipo_pieza_id', 'responsable_persona_id', 'prioridad',
    'fecha_inicio', 'fecha_compromiso', 'cerrado_en', 'usa_ia', 'confidencial', 'etapa_actual_id', 'version_final_id',
    'descarte_motivo_id', 'descarte_detalle', 'descartado_en', 'descartado_por']),
  'flujo.trabajo_etapa': new Set(['estado', 'responsable_persona_id', 'iniciado_en', 'terminado_en', 'ciclos']),
  'flujo.etapa_version': new Set(['estado', 'nivel_pendiente', 'contenido_texto', 'enlace_externo', 'notas',
    'enviada_en', 'enviada_por', 'cerrada_en']),
};
const FECHAS = new Set(['fecha_inicio', 'fecha_compromiso']);
const MOMENTOS = new Set(['cerrado_en', 'descartado_en', 'iniciado_en', 'terminado_en', 'enviada_en', 'cerrada_en']);

/** Cambia columnas de una lista cerrada. En las fechas con hora, 'now' = ahora y null = vacío. */
async function modificar(c: Consulta, tabla: keyof typeof COLUMNAS, id: number, cambios: Record<string, unknown>) {
  const sets: string[] = [];
  const valores: unknown[] = [id];
  for (const [col, valor] of Object.entries(cambios)) {
    if (valor === undefined) continue;
    if (!COLUMNAS[tabla].has(col)) throw new Error(`Columna no permitida: ${tabla}.${col}`);
    if (MOMENTOS.has(col)) {
      sets.push(`${col} = ${valor === AHORA ? 'now()' : 'null'}`);
    } else if (col === 'ciclos' && valor === '+1') {
      sets.push('ciclos = ciclos + 1');
    } else if (col === 'datos') {
      valores.push(JSON.stringify(valor));
      sets.push(`datos = $${valores.length}::jsonb`);
    } else {
      valores.push(valor);
      sets.push(`${col} = $${valores.length}${FECHAS.has(col) ? '::date' : ''}`);
    }
  }
  if (!sets.length) return;
  await c.query(`update ${tabla} set ${sets.join(', ')} where id = $1`, valores);
}

export const actualizar = (c: Consulta, id: number, cambios: Record<string, unknown>) => modificar(c, 'flujo.trabajo', id, cambios);
export const actualizarEtapa = (c: Consulta, id: number, cambios: Record<string, unknown>) => modificar(c, 'flujo.trabajo_etapa', id, cambios);
export const actualizarVersion = (c: Consulta, id: number, cambios: Record<string, unknown>) => modificar(c, 'flujo.etapa_version', id, cambios);

// ---------------------------------------------------------------------
// Etapas y versiones
// ---------------------------------------------------------------------
export interface Etapa {
  id: number;
  plantilla_etapa_id: number;
  orden: number;
  codigo: string;
  nombre: string;
  tipo: TipoEtapa;
  estado: EstadoEtapa;
  requiere_archivo: boolean;
  permite_texto: boolean;
  permite_enlace: boolean;
  opcional: boolean;
  responsable_persona_id: number | null;
  responsable: string | null;
  iniciado_en: Date | null;
  terminado_en: Date | null;
  ciclos: number;
}

export async function etapas(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<Etapa>(
    `select e.id, e.plantilla_etapa_id, e.orden, pe.codigo, e.nombre, pe.tipo, e.estado, pe.requiere_archivo,
            pe.permite_texto, pe.permite_enlace, pe.opcional, e.responsable_persona_id, ${NOMBRE('p')} as responsable,
            e.iniciado_en, e.terminado_en, e.ciclos
       from flujo.trabajo_etapa e
       join flujo.plantilla_etapa pe on pe.id = e.plantilla_etapa_id
       left join seg.persona p on p.id = e.responsable_persona_id
      where e.trabajo_id = $1 order by e.orden`,
    [trabajoId],
  );
  return rows;
}

export interface Version {
  id: number;
  trabajo_etapa_id: number;
  numero: number;
  estado: EstadoVersion;
  nivel_pendiente: number | null;
  contenido_texto: string | null;
  enlace_externo: string | null;
  notas: string | null;
  enviada_en: Date | null;
  cerrada_en: Date | null;
  autor: string | null;
  autor_persona_id: number | null;
  creado_en: Date;
  actualizado_en: Date;
}

export async function versiones(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<Version>(
    `select v.id, v.trabajo_etapa_id, v.numero, v.estado, v.nivel_pendiente, v.contenido_texto, v.enlace_externo, v.notas,
            v.enviada_en, v.cerrada_en, ${NOMBRE('p')} as autor, u.persona_id as autor_persona_id, v.creado_en, v.actualizado_en
       from flujo.etapa_version v
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       left join seg.usuario u on u.id = v.enviada_por
       left join seg.persona p on p.id = u.persona_id
      where e.trabajo_id = $1 order by e.orden, v.numero`,
    [trabajoId],
  );
  return rows;
}

/** Abre una versión nueva de la etapa (v1, v2…), partiendo del contenido de la anterior. */
export async function crearVersion(c: Consulta, etapaId: number, origenAprobacionId: number | null) {
  const { rows } = await c.query<{ id: number; numero: number }>(
    `insert into flujo.etapa_version (trabajo_etapa_id, numero, contenido_texto, enlace_externo, origen_aprobacion_id)
     select $1::bigint, coalesce(max(v.numero), 0)::smallint + 1,
            (select x.contenido_texto from flujo.etapa_version x where x.trabajo_etapa_id = $1 order by x.numero desc limit 1),
            (select x.enlace_externo from flujo.etapa_version x where x.trabajo_etapa_id = $1 order by x.numero desc limit 1),
            $2::bigint
       from flujo.etapa_version v where v.trabajo_etapa_id = $1
     returning id, numero`,
    [etapaId, origenAprobacionId],
  );
  return rows[0];
}

// ---------------------------------------------------------------------
// Aprobaciones
// ---------------------------------------------------------------------
export interface Decision {
  id: number;
  etapa_version_id: number;
  nivel: number;
  nivel_nombre: string | null;
  decision: 'aprobado' | 'observado' | 'rechazado';
  motivo: string | null;
  comentario: string | null;
  aprobador: string;
  registrado_por: string | null;
  registrado_por_tercero: boolean;
  canal: string;
  por_delegacion_de: string | null;
  etapa_retorno: string | null;
  decidido_en: Date;
}

export async function decisiones(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<Decision>(
    `select ap.id, ap.etapa_version_id, ap.nivel, n.nombre as nivel_nombre, ap.decision, m.nombre as motivo, ap.comentario,
            ${NOMBRE('pa')} as aprobador, ${NOMBRE('pr')} as registrado_por, ap.registrado_por_tercero, ap.canal,
            (select ${NOMBRE('pt')} from seg.delegacion d join seg.persona pt on pt.id = d.titular_persona_id
              where d.id = ap.delegacion_id) as por_delegacion_de,
            er.nombre as etapa_retorno, ap.decidido_en
       from flujo.aprobacion ap
       join flujo.etapa_version v on v.id = ap.etapa_version_id
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       join seg.persona pa on pa.id = ap.aprobador_persona_id
       left join seg.usuario ur on ur.id = ap.registrado_por
       left join seg.persona pr on pr.id = ur.persona_id
       left join flujo.plantilla_nivel n on n.id = ap.plantilla_nivel_id
       left join cat.motivo m on m.id = ap.motivo_id
       left join flujo.trabajo_etapa er on er.id = ap.etapa_retorno_id
      where e.trabajo_id = $1 order by ap.registrado_en, ap.id`,
    [trabajoId],
  );
  return rows;
}

export async function registrarDecision(c: Consulta, d: {
  versionId: number; nivelId: number; decision: 'aprobado' | 'observado' | 'rechazado'; etapaRetornoId: number | null;
  motivoId: number | null; comentario: string | null; aprobadorPersonaId: number; canal: string; delegacionId: number | null;
  evidenciaArchivoId?: number | null;
}) {
  const { rows } = await c.query<{ id: number }>(
    `insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, etapa_retorno_id, motivo_id, comentario,
        aprobador_persona_id, canal, delegacion_id, evidencia_archivo_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
    [d.versionId, d.nivelId, d.decision, d.etapaRetornoId, d.motivoId, d.comentario, d.aprobadorPersonaId, d.canal, d.delegacionId, d.evidenciaArchivoId ?? null],
  );
  return rows[0].id;
}

/** Delegaciones vigentes para aprobar piezas, con los roles de quien delegó. */
export async function delegacionesPiezas(c: Consulta, personaId: number) {
  const { rows } = await c.query<{ id: number; titular: string; roles: string[] }>(
    `select d.id, ${NOMBRE('p')} as titular,
            coalesce((select array_agg(distinct v.rol) from rep.v_permisos_vigentes v where v.persona_id = d.titular_persona_id), '{}') as roles
       from seg.delegacion d join seg.persona p on p.id = d.titular_persona_id and p.activo
      where d.delegado_persona_id = $1 and d.activo and d.alcance in ('todo','piezas')
        and d.vigente_desde <= current_date and (d.vigente_hasta is null or d.vigente_hasta >= current_date)
      order by d.id`,
    [personaId],
  );
  return rows;
}

/** Personas que hoy tienen alguno de los roles (para registrar una decisión en su nombre). */
export async function personasConRol(c: Consulta, roles: string[]) {
  if (!roles.length) return [];
  const { rows } = await c.query<{ id: number; nombre: string }>(
    `select distinct p.id, ${NOMBRE('p')} as nombre
       from rep.v_permisos_vigentes v join seg.persona p on p.id = v.persona_id
      where v.rol = any($1::text[]) and p.activo order by 2`,
    [roles],
  );
  return rows;
}

/** Persona que representa al solicitante de una solicitud; si no existe, se registra (sin cuenta). */
export async function personaDelSolicitante(c: Consulta, ticketId: number) {
  const t = await c.query<{ solicitante_persona_id: number | null; solicitante_nombre: string; solicitante_area_id: number; solicitante_sede_id: number | null }>(
    'select solicitante_persona_id, solicitante_nombre, solicitante_area_id, solicitante_sede_id from tic.ticket where id = $1', [ticketId]);
  if (!t.rows.length) return null;
  const s = t.rows[0];
  if (s.solicitante_persona_id) return s.solicitante_persona_id;
  const existente = await c.query<{ id: number }>(
    `select id from seg.persona p
      where lower(${NOMBRE('p')}) = lower(trim($1)) and area_id = $2 and activo order by id limit 1`,
    [s.solicitante_nombre, s.solicitante_area_id]);
  let id = existente.rows[0]?.id;
  if (!id) {
    const nueva = await c.query<{ id: number }>(
      `insert into seg.persona (nombres, apellidos, area_id, sede_id, cargo)
       values (trim($1), '', $2, $3, 'Solicitante') returning id`,
      [s.solicitante_nombre, s.solicitante_area_id, s.solicitante_sede_id]);
    id = nueva.rows[0].id;
  }
  await c.query('update tic.ticket set solicitante_persona_id = $2 where id = $1', [ticketId, id]);
  return id;
}

export interface Pendiente {
  version_id: number;
  numero: number;
  nivel_pendiente: number;
  enviada_en: Date | null;
  enlace_externo: string | null;
  extracto: string | null;
  notas: string | null;
  etapa: string;
  codigo: string;
  titulo: string;
  prioridad: string;
  confidencial: boolean;
  trabajo_id: number;
  area: string;
  fecha_compromiso: string | null;
  nivel_nombre: string;
  tipo_aprobador: 'rol' | 'solicitante';
  rol: string | null;
  rol_alterno: string | null;
  permite_registro_tercero: boolean;
  permite_autoaprobacion: boolean;
  autor: string | null;
  autor_persona_id: number | null;
  solicitante_persona_id: number | null;
  solicitante_nombre: string | null;
}

/** Versiones enviadas que esperan una decisión, ya filtradas por confidencialidad en SQL (sin N+1). */
export async function pendientesDeDecision(c: Consulta, acceso: { verConfidenciales: boolean; personaId: number }) {
  const { rows } = await c.query<Pendiente>(
    `select v.id as version_id, v.numero, v.nivel_pendiente, v.enviada_en, v.enlace_externo,
            left(v.contenido_texto, 400) as extracto, v.notas, e.nombre as etapa, t.codigo, t.titulo, t.prioridad,
            t.confidencial, t.id as trabajo_id, a.nombre as area, t.fecha_compromiso,
            n.nombre as nivel_nombre, n.tipo_aprobador, ra.codigo as rol, rb.codigo as rol_alterno, n.permite_registro_tercero,
            n.permite_autoaprobacion, ${NOMBRE('pa')} as autor, ua.persona_id as autor_persona_id, tk.solicitante_persona_id, tk.solicitante_nombre
       from flujo.etapa_version v
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       join flujo.trabajo t on t.id = e.trabajo_id
       join cat.area a on a.id = t.area_id
       join flujo.plantilla_nivel n on n.plantilla_etapa_id = e.plantilla_etapa_id and n.nivel = v.nivel_pendiente
       left join seg.rol ra on ra.id = n.rol_aprobador_id
       left join seg.rol rb on rb.id = n.rol_alterno_id
       left join seg.usuario ua on ua.id = v.enviada_por
       left join seg.persona pa on pa.id = ua.persona_id
       left join tic.ticket tk on tk.id = t.ticket_id
      where v.estado = 'enviada' and t.estado = 'en_revision'
        and (not t.confidencial or $1::boolean or ${PARTICIPA('$2')})
      order by case t.prioridad when 'urgente' then 0 when 'alta' then 1 else 2 end, v.enviada_en`,
    [acceso.verConfidenciales, acceso.personaId],
  );
  return rows;
}

// ---------------------------------------------------------------------
// Historial, comentarios, publicación, participantes, guiones
// ---------------------------------------------------------------------
export async function historial(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<{ estado_anterior: string | null; estado_nuevo: string; ocurrido_en: Date; usuario: string | null; motivo: string | null }>(
    `select h.estado_anterior, h.estado_nuevo, h.ocurrido_en, h.motivo, nullif(${NOMBRE('p')}, '') as usuario
       from flujo.historial_estado h
       left join seg.usuario u on u.id = h.usuario_id
       left join seg.persona p on p.id = u.persona_id
      where h.entidad = 'trabajo' and h.entidad_id = $1
      order by h.ocurrido_en, h.id`,
    [trabajoId],
  );
  return rows;
}

export async function comentarios(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<{ id: number; cuerpo: string; autor: string; autor_persona_id: number | null; creado_en: Date; menciones: string[] }>(
    `select co.id, co.cuerpo, coalesce(${NOMBRE('p')}, co.autor_nombre) as autor, co.autor_persona_id, co.creado_en,
            coalesce((select array_agg(${NOMBRE('pm')}) from flujo.mencion me join seg.persona pm on pm.id = me.persona_id
                       where me.comentario_id = co.id), '{}') as menciones
       from flujo.comentario co left join seg.persona p on p.id = co.autor_persona_id
      where co.trabajo_id = $1 and co.eliminado_en is null order by co.creado_en, co.id`,
    [trabajoId],
  );
  return rows;
}

export async function comentar(c: Consulta, trabajoId: number, personaId: number, cuerpo: string, usuarios: string[]) {
  const { rows } = await c.query<{ id: number }>(
    'insert into flujo.comentario (trabajo_id, autor_persona_id, cuerpo) values ($1, $2, $3) returning id',
    [trabajoId, personaId, cuerpo]);
  if (usuarios.length) {
    await c.query(
      `insert into flujo.mencion (comentario_id, persona_id)
       select $1, u.persona_id from seg.usuario u
        where u.activo and lower(u.usuario) = any($2::text[]) and u.persona_id <> $3
       on conflict do nothing`,
      [rows[0].id, usuarios.map(u => u.toLowerCase()), personaId]);
  }
  return rows[0].id;
}

export async function publicaciones(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<{ id: number; tipo: string; canal: string; publicado_en: Date; enlace: string | null; cantidad: number | null; sede: string | null; notas: string | null; registrado_por: string | null }>(
    `select pu.id, pu.tipo, ca.nombre as canal, pu.publicado_en, pu.enlace, pu.cantidad, s.nombre as sede, pu.notas,
            ${NOMBRE('p')} as registrado_por
       from pub.publicacion pu
       join cat.canal ca on ca.id = pu.canal_id
       left join cat.sede s on s.id = pu.sede_id
       left join seg.usuario u on u.id = pu.creado_por
       left join seg.persona p on p.id = u.persona_id
      where pu.trabajo_id = $1 order by pu.publicado_en, pu.id`,
    [trabajoId],
  );
  return rows;
}

export async function registrarPublicacion(c: Consulta, d: {
  trabajoId: number; versionId: number | null; canalId: number; tipo: string; fecha: string; enlace: string | null;
  cantidad: number | null; sedeId: number | null; notas: string | null;
}) {
  await c.query(
    `insert into pub.publicacion (trabajo_id, etapa_version_id, canal_id, tipo, publicado_en, enlace, cantidad, sede_id, notas)
     values ($1, $2, $3, $4, $5::date + time '12:00', $6, $7, $8, $9)`,
    [d.trabajoId, d.versionId, d.canalId, d.tipo, d.fecha, d.enlace, d.cantidad, d.sedeId, d.notas],
  );
}

export async function participantes(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<{ persona_id: number; nombre: string; rol: string }>(
    `select tp.persona_id, ${NOMBRE('p')} as nombre, tp.rol
       from flujo.trabajo_participante tp join seg.persona p on p.id = tp.persona_id
      where tp.trabajo_id = $1 order by 2`,
    [trabajoId],
  );
  return rows;
}

export async function fijarImplicados(c: Consulta, trabajoId: number, personas: number[]) {
  await c.query(`delete from flujo.trabajo_participante where trabajo_id = $1 and rol = 'implicado'`, [trabajoId]);
  if (personas.length) {
    await c.query(
      `insert into flujo.trabajo_participante (trabajo_id, persona_id, rol)
       select $1, x, 'implicado' from unnest($2::bigint[]) x on conflict do nothing`,
      [trabajoId, personas]);
  }
}

/** Búsqueda en el texto de los guiones (última versión de cada etapa con texto). */
export async function buscarGuiones(c: Consulta, f: { texto: string; verConfidenciales: boolean; personaId: number }) {
  const patron = `%${escaparLike(f.texto)}%`;
  const { rows } = await c.query<{ codigo: string; titulo: string; etapa: string; numero: number; estado: string; extracto: string; actualizado_en: Date }>(
    `select t.codigo, t.titulo, e.nombre as etapa, v.numero, v.estado,
            substring(v.contenido_texto from greatest(position(lower($1) in lower(v.contenido_texto)) - 80, 1) for 240) as extracto,
            v.actualizado_en
       from flujo.etapa_version v
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       join flujo.plantilla_etapa pe on pe.id = e.plantilla_etapa_id and pe.permite_texto
       join flujo.trabajo t on t.id = e.trabajo_id
      where v.contenido_texto ilike $4 escape '\\'
        and v.numero = (select max(x.numero) from flujo.etapa_version x where x.trabajo_etapa_id = e.id)
        and (not t.confidencial or $2::boolean or ${PARTICIPA('$3')})
      order by v.actualizado_en desc limit 50`,
    [f.texto, f.verConfidenciales, f.personaId, patron],
  );
  return rows;
}

export async function contarPorEstado(c: Consulta, f: { verConfidenciales: boolean; personaId: number }) {
  const { rows } = await c.query<{ estado: string; total: number; mios: number }>(
    `select t.estado, count(*)::int as total, count(*) filter (where ${PARTICIPA('$2')})::int as mios
       from flujo.trabajo t
      where (not t.confidencial or $1::boolean or ${PARTICIPA('$2')})
      group by t.estado`,
    [f.verConfidenciales, f.personaId],
  );
  return rows;
}

/** Al cambiar el responsable del trabajo, le pasa también las etapas abiertas que tenía el anterior. */
export async function reasignarEtapasAbiertas(c: Consulta, trabajoId: number, de: number, a: number) {
  await c.query(
    `update flujo.trabajo_etapa set responsable_persona_id = $3
      where trabajo_id = $1 and responsable_persona_id = $2 and estado in ('pendiente','en_curso','por_corregir')`,
    [trabajoId, de, a],
  );
}
