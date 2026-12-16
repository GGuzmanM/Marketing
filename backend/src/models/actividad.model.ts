import type { Consulta } from '../config/db.js';

const NOMBRE = (alias: string) => `trim(${alias}.nombres || ' ' || ${alias}.apellidos)`;

export type EstadoActividad = 'programada' | 'realizada' | 'cancelada';

export interface TipoActividad {
  id: number; codigo: string; nombre: string; area_id: number | null; requiere_lugar: boolean; color: string | null;
}

export async function tipos(c: Consulta) {
  const { rows } = await c.query<TipoActividad>(
    `select id, codigo, nombre, area_id, requiere_lugar, color from cat.tipo_actividad where activo order by nombre`);
  return rows;
}

export async function tipo(c: Consulta, id: number) {
  const { rows } = await c.query<TipoActividad>(
    `select id, codigo, nombre, area_id, requiere_lugar, color from cat.tipo_actividad where id = $1 and activo`, [id]);
  return rows[0] ?? null;
}

export async function lugares(c: Consulta) {
  const { rows } = await c.query<{ id: number; nombre: string; distrito: string | null }>(
    `select id, nombre, distrito from cat.lugar where activo order by nombre`);
  return rows;
}

export async function lugarActivo(c: Consulta, id: number) {
  return (await c.query('select 1 from cat.lugar where id = $1 and activo', [id])).rows.length > 0;
}

export async function sedeActiva(c: Consulta, id: number) {
  return (await c.query('select 1 from cat.sede where id = $1 and activo', [id])).rows.length > 0;
}

/** Lugar con ese nombre; si no existe, se registra para que la próxima vez se pueda elegir. */
export async function buscarOCrearLugar(c: Consulta, nombre: string) {
  const existente = await c.query<{ id: number }>(
    `select id from cat.lugar where lower(trim(nombre)) = lower(trim($1)) and activo order by id limit 1`, [nombre]);
  if (existente.rows.length) return existente.rows[0].id;
  const { rows } = await c.query<{ id: number }>(`insert into cat.lugar (nombre) values (trim($1)) returning id`, [nombre]);
  return rows[0].id;
}

export interface Actividad {
  id: number;
  titulo: string;
  descripcion: string | null;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  duracion_min: number | null;
  estado: EstadoActividad;
  confidencial: boolean;
  tipo_actividad_id: number;
  tipo_codigo: string;
  tipo: string;
  color: string | null;
  responsable_persona_id: number;
  responsable: string;
  sede_id: number | null;
  sede: string | null;
  lugar_id: number | null;
  lugar: string | null;
  lugar_texto: string | null;
  datos: { otras_personas?: string; motivo_cancelacion?: string };
  trabajo_id: number | null;
  trabajo_codigo: string | null;
  trabajo_titulo: string | null;
  creado_por: number | null;
}

const SELECCION = `
  select a.id, a.titulo, a.descripcion, to_char(a.fecha, 'YYYY-MM-DD') as fecha,
         to_char(a.hora_inicio, 'HH24:MI') as hora_inicio, to_char(a.hora_fin, 'HH24:MI') as hora_fin,
         a.duracion_min, a.estado, a.confidencial, a.tipo_actividad_id, ta.codigo as tipo_codigo, ta.nombre as tipo, ta.color,
         a.responsable_persona_id, ${NOMBRE('p')} as responsable, a.sede_id, s.nombre as sede, a.lugar_id, l.nombre as lugar,
         a.lugar_texto, a.datos, a.trabajo_id, t.codigo as trabajo_codigo, t.titulo as trabajo_titulo, a.creado_por
    from ops.actividad a
    join cat.tipo_actividad ta on ta.id = a.tipo_actividad_id
    join seg.persona p on p.id = a.responsable_persona_id
    left join cat.sede s on s.id = a.sede_id
    left join cat.lugar l on l.id = a.lugar_id
    left join flujo.trabajo t on t.id = a.trabajo_id`;

/** Está en la actividad: la lleva o participa. */
const INTERVIENE = (persona: string) =>
  `(a.responsable_persona_id = ${persona} or exists (select 1 from ops.actividad_participante ap where ap.actividad_id = a.id and ap.persona_id = ${persona}))`;

export interface Filtros {
  desde: string;
  hasta: string;
  personaId: number | null;
  tipoId: number | null;
  estados: EstadoActividad[] | null;
  trabajoId: number | null;
  /** Quien consulta: las confidenciales solo las ve quien interviene, quien las registró o quien tiene el permiso */
  veConfidencial: boolean;
  miPersonaId: number;
  miUsuarioId: number;
}

export async function listar(c: Consulta, f: Filtros) {
  const { rows } = await c.query<Actividad>(
    `${SELECCION}
      where a.fecha between $1::date and $2::date
        and ($3::bigint is null or ${INTERVIENE('$3')})
        and ($4::bigint is null or a.tipo_actividad_id = $4)
        and ($5::text[] is null or a.estado = any($5::text[]))
        and ($6::bigint is null or a.trabajo_id = $6)
        and (not a.confidencial or $7::boolean or a.creado_por = $9 or ${INTERVIENE('$8')})
      order by a.fecha, a.hora_inicio nulls last, a.id`,
    [f.desde, f.hasta, f.personaId, f.tipoId, f.estados, f.trabajoId, f.veConfidencial, f.miPersonaId, f.miUsuarioId],
  );
  return rows;
}

export async function buscar(c: Consulta, id: number, bloquear = false) {
  if (bloquear) await c.query('select 1 from ops.actividad where id = $1 for update', [id]);
  const { rows } = await c.query<Actividad>(`${SELECCION} where a.id = $1`, [id]);
  return rows[0] ?? null;
}

export interface Participante { actividad_id: number; persona_id: number; nombre: string }

export async function participantes(c: Consulta, actividades: number[]) {
  if (!actividades.length) return [];
  const { rows } = await c.query<Participante>(
    `select ap.actividad_id, ap.persona_id, ${NOMBRE('p')} as nombre
       from ops.actividad_participante ap join seg.persona p on p.id = ap.persona_id
      where ap.actividad_id = any($1::bigint[]) order by 3`,
    [actividades],
  );
  return rows;
}

export interface DatosActividad {
  tipoActividadId: number;
  titulo: string;
  descripcion: string | null;
  trabajoId: number | null;
  responsablePersonaId: number;
  fecha: string;
  horaInicio: string | null;
  horaFin: string | null;
  duracionMin: number | null;
  sedeId: number | null;
  lugarId: number | null;
  lugarTexto: string | null;
  estado: EstadoActividad;
  datos: object;
  confidencial: boolean;
}

export async function crear(c: Consulta, d: DatosActividad) {
  const { rows } = await c.query<{ id: number }>(
    `insert into ops.actividad (tipo_actividad_id, titulo, descripcion, trabajo_id, responsable_persona_id, fecha, hora_inicio, hora_fin,
                                duracion_min, sede_id, lugar_id, lugar_texto, estado, datos, confidencial)
     values ($1, $2, $3, $4, $5, $6::date, $7::time, $8::time, $9, $10, $11, $12, $13, $14::jsonb, $15) returning id`,
    [d.tipoActividadId, d.titulo, d.descripcion, d.trabajoId, d.responsablePersonaId, d.fecha, d.horaInicio, d.horaFin,
      d.duracionMin, d.sedeId, d.lugarId, d.lugarTexto, d.estado, JSON.stringify(d.datos), d.confidencial],
  );
  return rows[0].id;
}

export async function actualizar(c: Consulta, id: number, d: DatosActividad) {
  await c.query(
    `update ops.actividad
        set tipo_actividad_id = $2, titulo = $3, descripcion = $4, trabajo_id = $5, responsable_persona_id = $6, fecha = $7::date,
            hora_inicio = $8::time, hora_fin = $9::time, duracion_min = $10, sede_id = $11, lugar_id = $12, lugar_texto = $13,
            estado = $14, datos = $15::jsonb, confidencial = $16, actualizado_en = now()
      where id = $1`,
    [id, d.tipoActividadId, d.titulo, d.descripcion, d.trabajoId, d.responsablePersonaId, d.fecha, d.horaInicio, d.horaFin,
      d.duracionMin, d.sedeId, d.lugarId, d.lugarTexto, d.estado, JSON.stringify(d.datos), d.confidencial],
  );
}

/** Deja como participantes exactamente a estas personas (sin contar al responsable) en bloque, sin N+1. */
export async function fijarParticipantes(c: Consulta, actividadId: number, personas: number[]) {
  await c.query(
    `delete from ops.actividad_participante where actividad_id = $1 and persona_id is not null and not (persona_id = any($2::bigint[]))`,
    [actividadId, personas],
  );
  if (personas.length) {
    await c.query(
      `insert into ops.actividad_participante (actividad_id, persona_id)
       select $1, p from unnest($2::bigint[]) as p
        where not exists (select 1 from ops.actividad_participante ap where ap.actividad_id = $1 and ap.persona_id = p)`,
      [actividadId, personas],
    );
  }
}

/** Personas activas entre las indicadas. */
export async function personasActivas(c: Consulta, ids: number[]) {
  if (!ids.length) return [];
  const { rows } = await c.query<{ id: number }>('select id from seg.persona where id = any($1::bigint[]) and activo', [ids]);
  return rows.map(r => Number(r.id));
}
