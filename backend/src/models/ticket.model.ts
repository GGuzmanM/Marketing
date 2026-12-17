import type { Consulta } from '../config/db.js';
import { escaparLike } from '../utils/validacion.js';

export type EstadoTicket =
  | 'nuevo' | 'por_aprobar' | 'requiere_info' | 'aprobado' | 'en_produccion'
  | 'por_validar' | 'cerrado' | 'rechazado' | 'duplicado' | 'cancelado';

export type ResultadoCierre = 'conforme' | 'con_observaciones' | 'no_conforme' | 'sin_respuesta';

export interface NuevoTicket {
  origen: 'formulario' | 'verbal' | 'interno_marketing';
  estado: EstadoTicket;
  solicitanteNombre: string;
  solicitantePersonaId: number | null;
  solicitanteAreaId: number;
  solicitanteSedeId: number | null;
  solicitanteContacto: string | null;
  titulo: string;
  descripcion: string;
  tipoPiezaId: number | null;
  areaDestinoId: number | null;
  prioridad: 'baja' | 'normal' | 'alta' | 'urgente';
  motivoUrgencia: string | null;
  fechaDeseada: string | null;
  confidencial: boolean;
  ipOrigen: string | null;
  claveHash: string;
}

export async function crear(c: Consulta, t: NuevoTicket) {
  const { rows } = await c.query<{ id: number; codigo: string }>(
    `insert into tic.ticket
       (origen, estado, solicitante_nombre, solicitante_persona_id, solicitante_area_id, solicitante_sede_id,
        solicitante_contacto, titulo, descripcion, tipo_pieza_id, area_destino_id, prioridad, motivo_urgencia,
        fecha_deseada, confidencial, ip_origen, clave_validacion_hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::date,$15,$16::inet,$17)
     returning id, codigo`,
    [t.origen, t.estado, t.solicitanteNombre, t.solicitantePersonaId, t.solicitanteAreaId, t.solicitanteSedeId,
     t.solicitanteContacto, t.titulo, t.descripcion, t.tipoPiezaId, t.areaDestinoId, t.prioridad, t.motivoUrgencia,
     t.fechaDeseada, t.confidencial, t.ipOrigen, t.claveHash],
  );
  return rows[0];
}

export interface TicketResumen {
  id: number;
  codigo: string;
  titulo: string;
  estado: EstadoTicket;
  prioridad: string;
  origen: string;
  solicitante_nombre: string;
  area: string;
  sede: string | null;
  tipo_pieza: string | null;
  area_destino: string | null;
  asignado: string | null;
  fecha_deseada: string | null;
  plazo_acordado: string | null;
  confidencial: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

export interface TicketDetalle extends TicketResumen {
  descripcion: string;
  solicitante_contacto: string | null;
  motivo_urgencia: string | null;
  asignado_persona_id: number | null;
  area_destino_id: number | null;
  tipo_pieza_id: number | null;
  resultado_cierre: ResultadoCierre | null;
  cerrado_en: Date | null;
  duplicado_de: string | null;
}

const SELECT_RESUMEN = `
  select t.id, t.codigo, t.titulo, t.estado, t.prioridad, t.origen, t.solicitante_nombre,
         a.nombre as area, s.nombre as sede, tp.nombre as tipo_pieza, ad.nombre as area_destino,
         nullif(trim(pa.nombres || ' ' || pa.apellidos), '') as asignado,
         t.fecha_deseada, t.plazo_acordado, t.confidencial, t.creado_en, t.actualizado_en
    from tic.ticket t
    join cat.area a on a.id = t.solicitante_area_id
    left join cat.sede s on s.id = t.solicitante_sede_id
    left join cat.tipo_pieza tp on tp.id = t.tipo_pieza_id
    left join cat.area ad on ad.id = t.area_destino_id
    left join seg.persona pa on pa.id = t.asignado_persona_id`;

export async function listar(
  c: Consulta,
  f: { estados?: string[]; texto?: string; asignadoA?: number; verConfidenciales: boolean; personaId: number; limite: number },
) {
  const patron = f.texto ? `%${escaparLike(f.texto)}%` : null;
  const { rows } = await c.query<TicketResumen>(
    `${SELECT_RESUMEN}
      where ($1::text[] is null or t.estado = any($1))
        and ($2::text is null or t.codigo ilike $2 escape '\\' or t.titulo ilike $2 escape '\\'
             or t.solicitante_nombre ilike $2 escape '\\')
        and (not t.confidencial or $3::boolean or t.asignado_persona_id = $4)
        and ($6::bigint is null or t.asignado_persona_id = $6)
      order by case t.prioridad when 'urgente' then 0 when 'alta' then 1 else 2 end, t.creado_en desc
      limit $5`,
    [f.estados?.length ? f.estados : null, patron, f.verConfidenciales, f.personaId, f.limite, f.asignadoA ?? null],
  );
  return rows;
}

export async function buscarPorCodigo(c: Consulta, codigo: string, bloquear = false) {
  const { rows } = await c.query<TicketDetalle>(
    `${SELECT_RESUMEN.replace('t.fecha_deseada,', `t.fecha_deseada, t.descripcion, t.solicitante_contacto, t.motivo_urgencia,
         t.asignado_persona_id, t.area_destino_id, t.tipo_pieza_id, t.resultado_cierre, t.cerrado_en,
         (select d.codigo from tic.ticket d where d.id = t.duplicado_de_id) as duplicado_de,`)}
      where t.codigo = upper($1)
      ${bloquear ? 'for update of t' : ''}`,
    [codigo],
  );
  return rows[0] ?? null;
}

/** Campos que se pueden cambiar desde las acciones del servicio (lista cerrada). */
export interface CambiosTicket {
  estado?: EstadoTicket;
  area_destino_id?: number | null;
  asignado_persona_id?: number | null;
  prioridad?: string;
  motivo_urgencia?: string | null;
  plazo_acordado?: string | null;
  confidencial?: boolean;
  resultado_cierre?: ResultadoCierre | null;
  cerrado_en?: 'now' | null;
  duplicado_de_id?: number | null;
}

const COLUMNAS = new Set([
  'estado', 'area_destino_id', 'asignado_persona_id', 'prioridad', 'motivo_urgencia',
  'plazo_acordado', 'confidencial', 'resultado_cierre', 'cerrado_en', 'duplicado_de_id',
]);

/** Estado actual de la solicitud, bloqueándola hasta que termine la transacción. */
export async function estadoBloqueado(c: Consulta, id: number) {
  const { rows } = await c.query<{ codigo: string; estado: EstadoTicket }>('select codigo, estado from tic.ticket where id = $1 for update', [id]);
  return rows[0] ?? null;
}

export async function actualizar(c: Consulta, id: number, cambios: CambiosTicket) {
  const sets: string[] = [];
  const valores: unknown[] = [id];
  for (const [col, valor] of Object.entries(cambios)) {
    if (valor === undefined) continue;
    if (!COLUMNAS.has(col)) throw new Error(`Columna no permitida: ${col}`);
    if (col === 'cerrado_en') {
      sets.push(valor === 'now' ? 'cerrado_en = now()' : 'cerrado_en = null');
      continue;
    }
    valores.push(valor);
    sets.push(`${col} = $${valores.length}${col === 'plazo_acordado' ? '::date' : ''}`);
  }
  if (!sets.length) return;
  await c.query(`update tic.ticket set ${sets.join(', ')} where id = $1`, valores);
}

export async function historial(c: Consulta, ticketId: number) {
  const { rows } = await c.query<{ estado_anterior: string | null; estado_nuevo: string; ocurrido_en: Date; usuario: string | null; motivo: string | null }>(
    `select h.estado_anterior, h.estado_nuevo, h.ocurrido_en, h.motivo,
            nullif(trim(p.nombres || ' ' || p.apellidos), '') as usuario
       from flujo.historial_estado h
       left join seg.usuario u on u.id = h.usuario_id
       left join seg.persona p on p.id = u.persona_id
      where h.entidad = 'ticket' and h.entidad_id = $1
      order by h.ocurrido_en, h.id`,
    [ticketId],
  );
  return rows;
}

/** Datos mínimos para que el solicitante vea el avance con su código. */
export async function consultaPublica(c: Consulta, codigo: string, bloquear = false) {
  const { rows } = await c.query<{
    id: number; codigo: string; titulo: string; estado: EstadoTicket; confidencial: boolean; area_destino: string | null;
    creado_en: Date; actualizado_en: Date; clave_validacion_hash: string | null; resultado_cierre: ResultadoCierre | null;
  }>(
    `select t.id, t.codigo, t.titulo, t.estado, t.confidencial, ad.nombre as area_destino, t.creado_en, t.actualizado_en,
            t.clave_validacion_hash, t.resultado_cierre
       from tic.ticket t left join cat.area ad on ad.id = t.area_destino_id
      where t.codigo = upper($1)${bloquear ? ' for update of t' : ''}`,
    [codigo],
  );
  return rows[0] ?? null;
}

/** Último mensaje de Marketing al pedir información (para mostrarlo al solicitante). */
export async function ultimoMotivo(c: Consulta, ticketId: number, estado: string) {
  const { rows } = await c.query<{ motivo: string | null }>(
    `select motivo from flujo.historial_estado
      where entidad = 'ticket' and entidad_id = $1 and estado_nuevo = $2
      order by ocurrido_en desc, id desc limit 1`,
    [ticketId, estado],
  );
  return rows[0]?.motivo ?? null;
}

/** ¿La persona puede aprobar tickets por una delegación vigente? Devuelve la delegación y el nombre del titular. */
export async function delegacionVigente(c: Consulta, personaId: number) {
  const { rows } = await c.query<{ id: number; titular: string }>(
    `select d.id, trim(p.nombres || ' ' || p.apellidos) as titular
       from seg.delegacion d
       join seg.persona p on p.id = d.titular_persona_id and p.activo
      where d.delegado_persona_id = $1 and d.activo and d.alcance in ('todo','tickets')
        and d.vigente_desde <= current_date and (d.vigente_hasta is null or d.vigente_hasta >= current_date)
        and exists (select 1 from rep.v_permisos_vigentes v
                     where v.persona_id = d.titular_persona_id and v.permiso = 'ticket.aprobar')
      order by d.id
      limit 1`,
    [personaId],
  );
  return rows[0] ?? null;
}

/** Deja constancia de la decisión de aprobación o rechazo (flujo.aprobacion, inmutable). */
export async function registrarDecision(
  c: Consulta,
  d: { ticketId: number; decision: 'aprobado' | 'rechazado'; aprobadorPersonaId: number; comentario: string | null; delegacionId: number | null },
) {
  await c.query(
    `insert into flujo.aprobacion (ticket_id, decision, aprobador_persona_id, comentario, delegacion_id)
     values ($1, $2, $3, $4, $5)`,
    [d.ticketId, d.decision, d.aprobadorPersonaId, d.comentario, d.delegacionId],
  );
}

/** Cuándo pasó la solicitud por última vez a un estado (null si nunca). */
export async function ultimoCambioA(c: Consulta, ticketId: number, estado: EstadoTicket) {
  const { rows } = await c.query<{ ocurrido_en: Date }>(
    `select ocurrido_en from flujo.historial_estado
      where entidad = 'ticket' and entidad_id = $1 and estado_nuevo = $2
      order by ocurrido_en desc, id desc limit 1`,
    [ticketId, estado],
  );
  return rows[0]?.ocurrido_en ?? null;
}
