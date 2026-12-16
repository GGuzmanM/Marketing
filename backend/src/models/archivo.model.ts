import type { Consulta } from '../config/db.js';

const NOMBRE = (alias: string) => `trim(${alias}.nombres || ' ' || ${alias}.apellidos)`;

export interface Almacen { id: number; codigo: string; ruta_base: string }

/** Almacén donde se escriben los archivos nuevos del sistema. */
export async function almacenActivo(c: Consulta) {
  const { rows } = await c.query<Almacen>(
    `select id, codigo, ruta_base from dam.almacen
      where activo and codigo <> 'NAS_BRUTO' order by (codigo = 'NAS_MKT') desc, id limit 1`,
  );
  return rows[0] ?? null;
}

export async function almacenPorId(c: Consulta, id: number) {
  const { rows } = await c.query<Almacen>(
    `select id, codigo, ruta_base from dam.almacen where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export type EstadoArchivo = 'subiendo' | 'procesando' | 'disponible' | 'error' | 'eliminado';

export interface Archivo {
  id: number;
  uuid: string;
  almacen_id: number;
  ruta_relativa: string;
  nombre_original: string;
  extension: string;
  mime: string | null;
  tamano_bytes: number;
  hash_sha256: string | null;
  miniatura_ruta: string | null;
  estado: EstadoArchivo;
  metadatos: Record<string, any>;
  creado_por: number | null;
  creado_en: Date;
}

const COLUMNAS = `a.id, a.uuid, a.almacen_id, a.ruta_relativa, a.nombre_original, a.extension, a.mime, a.tamano_bytes,
  a.hash_sha256, a.miniatura_ruta, a.estado, a.metadatos, a.creado_por, a.creado_en`;

export async function buscarPorUuid(c: Consulta, uuid: string, bloquear = false) {
  const { rows } = await c.query<Archivo>(
    `select ${COLUMNAS} from dam.archivo a where a.uuid = $1::uuid ${bloquear ? 'for update' : ''}`, [uuid]);
  return rows[0] ?? null;
}

export async function crearSubida(c: Consulta, d: {
  almacenId: number; nombreOriginal: string; extension: string; mime: string; tamano: number; destino: object;
}) {
  const { rows } = await c.query<{ id: number; uuid: string }>(
    `insert into dam.archivo (almacen_id, ruta_relativa, nombre_original, extension, mime, tamano_bytes, estado, metadatos)
     values ($1, '_subiendo/' || gen_random_uuid()::text, $2, $3, $4, $5, 'subiendo', $6::jsonb)
     returning id, uuid`,
    [d.almacenId, d.nombreOriginal, d.extension, d.mime, d.tamano, JSON.stringify({ destino: d.destino })],
  );
  // La parte en curso lleva el mismo identificador público que el archivo
  await c.query(`update dam.archivo set ruta_relativa = '_subiendo/' || uuid::text || '.parte' where id = $1`, [rows[0].id]);
  return rows[0];
}

/** Archivo que ya está completo en su carpeta (lo que adjunta el solicitante llega en una sola petición). */
export async function crearDisponible(c: Consulta, d: {
  almacenId: number; ruta: string; nombreOriginal: string; extension: string; mime: string; tamano: number; hash: string; metadatos: object;
}) {
  const { rows } = await c.query<{ id: number; uuid: string }>(
    `insert into dam.archivo (almacen_id, ruta_relativa, nombre_original, extension, mime, tamano_bytes, hash_sha256, estado, metadatos)
     values ($1, $2, $3, $4, $5, $6, $7, 'disponible', $8::jsonb)
     returning id, uuid`,
    [d.almacenId, d.ruta, d.nombreOriginal, d.extension, d.mime, d.tamano, d.hash, JSON.stringify(d.metadatos)],
  );
  return rows[0];
}

/** Cuántos archivos adjuntó el solicitante (sin cuenta) a una solicitud; `desde` = solo los posteriores a ese momento. */
export async function contarDeSolicitante(c: Consulta, ticketId: number, desde: Date | null = null) {
  const { rows } = await c.query<{ total: number }>(
    `select count(*)::int as total from tic.ticket_archivo ta
       join dam.archivo a on a.id = ta.archivo_id and a.estado = 'disponible' and a.creado_por is null
      where ta.ticket_id = $1 and ($2::timestamptz is null or ta.creado_en >= $2)`,
    [ticketId, desde],
  );
  return rows[0].total;
}

export async function actualizar(c: Consulta, id: number, cambios: Partial<{
  ruta_relativa: string; hash_sha256: string; estado: EstadoArchivo; ancho_px: number | null; alto_px: number | null;
  miniatura_ruta: string | null; eliminado: boolean;
}>) {
  const partes: string[] = [];
  const valores: unknown[] = [];
  for (const [campo, valor] of Object.entries(cambios)) {
    if (valor === undefined) continue;
    if (campo === 'eliminado') { partes.push(`eliminado_en = now()`); continue; }
    valores.push(valor);
    partes.push(`${campo} = $${valores.length}`);
  }
  if (!partes.length) return;
  valores.push(id);
  await c.query(`update dam.archivo set ${partes.join(', ')}, actualizado_en = now() where id = $${valores.length}`, valores);
}

export const borrar = (c: Consulta, id: number) => c.query(`delete from dam.archivo where id = $1 and estado = 'subiendo'`, [id]);

export async function rutaOcupada(c: Consulta, almacenId: number, ruta: string) {
  const { rows } = await c.query(`select 1 from dam.archivo where almacen_id = $1 and ruta_relativa = $2`, [almacenId, ruta]);
  return rows.length > 0;
}

/** Carpeta que ya usa un trabajo o una solicitud: si cambia el título, la carpeta no se renombra. */
export async function carpetaExistente(c: Consulta, almacenId: number, prefijo: string) {
  const { rows } = await c.query<{ ruta_relativa: string }>(
    `select ruta_relativa from dam.archivo
      where almacen_id = $1 and left(ruta_relativa, $3) = $2 and estado <> 'subiendo' order by id limit 1`,
    [almacenId, prefijo, prefijo.length],
  );
  return rows[0]?.ruta_relativa ?? null;
}

/** Otro archivo disponible con el mismo contenido, respetando confidencialidad (RF-40). */
export async function duplicado(
  c: Consulta,
  hash: string,
  exceptoId: number,
  acceso: { verConfidenciales: boolean; personaId: number },
) {
  const { rows } = await c.query<{ nombre_original: string; trabajo: string | null; ticket: string | null }>(
    `select a.nombre_original,
            (select t.codigo from flujo.etapa_version_archivo va
               join flujo.etapa_version v on v.id = va.etapa_version_id
               join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
               join flujo.trabajo t on t.id = e.trabajo_id
              where va.archivo_id = a.id
                and (not t.confidencial or $3::boolean
                     or t.responsable_persona_id = $4
                     or exists (select 1 from flujo.trabajo_etapa pe_ where pe_.trabajo_id = t.id and pe_.responsable_persona_id = $4)
                     or exists (select 1 from flujo.trabajo_participante pp_ where pp_.trabajo_id = t.id and pp_.persona_id = $4))
              limit 1) as trabajo,
            (select k.codigo from tic.ticket_archivo ta
               join tic.ticket k on k.id = ta.ticket_id
              where ta.archivo_id = a.id
                and (not k.confidencial or $3::boolean or k.asignado_persona_id = $4)
              limit 1) as ticket
       from dam.archivo a
      where a.hash_sha256 = $1 and a.id <> $2 and a.estado = 'disponible'
        and (
          exists (select 1 from flujo.etapa_version_archivo va
                    join flujo.etapa_version v on v.id = va.etapa_version_id
                    join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
                    join flujo.trabajo t on t.id = e.trabajo_id
                   where va.archivo_id = a.id
                     and (not t.confidencial or $3::boolean
                          or t.responsable_persona_id = $4
                          or exists (select 1 from flujo.trabajo_etapa pe_ where pe_.trabajo_id = t.id and pe_.responsable_persona_id = $4)
                          or exists (select 1 from flujo.trabajo_participante pp_ where pp_.trabajo_id = t.id and pp_.persona_id = $4)))
          or exists (select 1 from tic.ticket_archivo ta
                       join tic.ticket k on k.id = ta.ticket_id
                      where ta.archivo_id = a.id
                        and (not k.confidencial or $3::boolean or k.asignado_persona_id = $4))
        )
      order by a.id limit 1`,
    [hash, exceptoId, acceso.verConfidenciales, acceso.personaId],
  );
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------
// Vínculos: a qué pertenece cada archivo
// ---------------------------------------------------------------------
export async function vincularVersion(c: Consulta, versionId: number, archivoId: number) {
  await c.query(
    `insert into flujo.etapa_version_archivo (etapa_version_id, archivo_id, es_principal, orden)
     select $1, $2, not exists (select 1 from flujo.etapa_version_archivo x where x.etapa_version_id = $1),
            coalesce((select max(x.orden) + 1 from flujo.etapa_version_archivo x where x.etapa_version_id = $1), 0)`,
    [versionId, archivoId],
  );
}

export const desvincularVersion = (c: Consulta, archivoId: number) =>
  c.query(`delete from flujo.etapa_version_archivo where archivo_id = $1`, [archivoId]);

export const vincularTicket = (c: Consulta, ticketId: number, archivoId: number) =>
  c.query(`insert into tic.ticket_archivo (ticket_id, archivo_id) values ($1, $2)`, [ticketId, archivoId]);

export const desvincularTicket = (c: Consulta, archivoId: number) =>
  c.query(`delete from tic.ticket_archivo where archivo_id = $1`, [archivoId]);

export interface Vinculo {
  tipo: 'version' | 'evidencia' | 'ticket';
  codigo: string;
  version_id: number | null;
  version_estado: string | null;
}

/** A qué trabajo o solicitud pertenece un archivo (null = todavía a nada). */
export async function vinculo(c: Consulta, archivoId: number): Promise<Vinculo | null> {
  const { rows } = await c.query<Vinculo>(
    `select 'version' as tipo, t.codigo, v.id as version_id, v.estado as version_estado
       from flujo.etapa_version_archivo va
       join flujo.etapa_version v on v.id = va.etapa_version_id
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       join flujo.trabajo t on t.id = e.trabajo_id
      where va.archivo_id = $1
     union all
     select 'evidencia', t.codigo, v.id, v.estado
       from flujo.aprobacion ap
       join flujo.etapa_version v on v.id = ap.etapa_version_id
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       join flujo.trabajo t on t.id = e.trabajo_id
      where ap.evidencia_archivo_id = $1
     union all
     select 'ticket', k.codigo, null, null
       from tic.ticket_archivo ta join tic.ticket k on k.id = ta.ticket_id
      where ta.archivo_id = $1
     limit 1`,
    [archivoId],
  );
  return rows[0] ?? null;
}

/** Lo que las pantallas necesitan de un archivo. Nunca incluye la ruta física. */
export interface ArchivoVista {
  uuid: string;
  nombre: string;
  extension: string;
  tamano_bytes: number;
  ancho_px: number | null;
  alto_px: number | null;
  tiene_miniatura: boolean;
  subido_por: string | null;
  subido_por_usuario_id: number | null;
  creado_en: Date;
}

const VISTA = `a.uuid, a.nombre_original as nombre, a.extension, a.tamano_bytes, a.ancho_px, a.alto_px,
  a.miniatura_ruta is not null as tiene_miniatura, nullif(${NOMBRE('p')}, '') as subido_por,
  a.creado_por as subido_por_usuario_id, a.creado_en`;
const AUTOR = `left join seg.usuario u on u.id = a.creado_por left join seg.persona p on p.id = u.persona_id`;

export async function deTrabajo(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<ArchivoVista & { etapa_version_id: number }>(
    `select ${VISTA}, va.etapa_version_id
       from flujo.etapa_version_archivo va
       join dam.archivo a on a.id = va.archivo_id and a.estado = 'disponible'
       join flujo.etapa_version v on v.id = va.etapa_version_id
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       ${AUTOR}
      where e.trabajo_id = $1 order by va.orden, a.id`,
    [trabajoId],
  );
  return rows;
}

export async function deVersiones(c: Consulta, versiones: number[]) {
  if (!versiones.length) return [];
  const { rows } = await c.query<ArchivoVista & { etapa_version_id: number }>(
    `select ${VISTA}, va.etapa_version_id
       from flujo.etapa_version_archivo va
       join dam.archivo a on a.id = va.archivo_id and a.estado = 'disponible'
       ${AUTOR}
      where va.etapa_version_id = any($1::bigint[]) order by va.orden, a.id`,
    [versiones],
  );
  return rows;
}

export async function contarDeVersion(c: Consulta, versionId: number) {
  const { rows } = await c.query<{ total: number }>(
    `select count(*)::int as total from flujo.etapa_version_archivo va
       join dam.archivo a on a.id = va.archivo_id and a.estado = 'disponible'
      where va.etapa_version_id = $1`,
    [versionId],
  );
  return rows[0].total;
}

/** Evidencias de las decisiones registradas en un trabajo, por decisión. */
export async function evidenciasDeTrabajo(c: Consulta, trabajoId: number) {
  const { rows } = await c.query<ArchivoVista & { aprobacion_id: number }>(
    `select ${VISTA}, ap.id as aprobacion_id
       from flujo.aprobacion ap
       join dam.archivo a on a.id = ap.evidencia_archivo_id and a.estado = 'disponible'
       join flujo.etapa_version v on v.id = ap.etapa_version_id
       join flujo.trabajo_etapa e on e.id = v.trabajo_etapa_id
       ${AUTOR}
      where e.trabajo_id = $1`,
    [trabajoId],
  );
  return rows;
}

export async function deTicket(c: Consulta, ticketId: number) {
  const { rows } = await c.query<ArchivoVista>(
    `select ${VISTA}
       from tic.ticket_archivo ta
       join dam.archivo a on a.id = ta.archivo_id and a.estado = 'disponible'
       ${AUTOR}
      where ta.ticket_id = $1 order by a.id`,
    [ticketId],
  );
  return rows;
}

/** Archivos con su ubicación, para copiar la versión final a la carpeta FINAL. */
export async function rutasDeVersion(c: Consulta, versionId: number) {
  const { rows } = await c.query<{ ruta_relativa: string; extension: string }>(
    `select a.ruta_relativa, a.extension
       from flujo.etapa_version_archivo va
       join dam.archivo a on a.id = va.archivo_id and a.estado = 'disponible'
      where va.etapa_version_id = $1 order by va.orden, a.id`,
    [versionId],
  );
  return rows;
}

export async function codigoArea(c: Consulta, areaId: number) {
  const { rows } = await c.query<{ codigo: string }>(`select codigo from cat.area where id = $1`, [areaId]);
  return rows[0]?.codigo ?? 'MKT';
}

/** Subidas que nunca terminaron (para limpiar sus partes). */
export async function subidasAbandonadas(c: Consulta, horas: number) {
  const { rows } = await c.query<Archivo>(
    `select ${COLUMNAS} from dam.archivo a
      where a.estado = 'subiendo' and a.actualizado_en < now() - make_interval(hours => $1)`,
    [horas],
  );
  return rows;
}

/** Evidencias que alguien subió pero nunca llegó a unir a una decisión (cerró la pantalla, cambió de idea). */
export async function evidenciasSueltas(c: Consulta, horas: number) {
  const { rows } = await c.query<Archivo>(
    `select ${COLUMNAS} from dam.archivo a
      where a.estado = 'disponible' and a.metadatos->'destino'->>'tipo' = 'evidencia'
        and a.actualizado_en < now() - make_interval(hours => $1)
        and not exists (select 1 from flujo.aprobacion ap where ap.evidencia_archivo_id = a.id)`,
    [horas],
  );
  return rows;
}

export const tocar = (c: Consulta, id: number) => c.query(`update dam.archivo set actualizado_en = now() where id = $1`, [id]);
