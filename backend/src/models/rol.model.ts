import type { Consulta } from '../config/db.js';

export async function listarRoles(c: Consulta) {
  const { rows } = await c.query<{ codigo: string; nombre: string; descripcion: string | null; permisos: string[] }>(
    `select r.codigo, r.nombre, r.descripcion,
            coalesce(array_agg(p.codigo order by p.codigo) filter (where p.id is not null), '{}') as permisos
       from seg.rol r
       left join seg.rol_permiso rp on rp.rol_id = r.id
       left join seg.permiso p on p.id = rp.permiso_id
      where r.activo
      group by r.id order by r.id`,
  );
  return rows;
}

export interface AsignacionRol {
  id: number;
  rol: string;
  rol_nombre: string;
  vigente_desde: string;
  vigente_hasta: string | null;
  motivo: string | null;
  vigente: boolean;
}

/** Todas las asignaciones (vigentes, futuras y pasadas) de un usuario. */
export async function asignaciones(c: Consulta, usuarioId: number) {
  const { rows } = await c.query<AsignacionRol>(
    `select ur.id, r.codigo as rol, r.nombre as rol_nombre, ur.vigente_desde, ur.vigente_hasta, ur.motivo,
            (r.activo and ur.vigente_desde <= current_date and (ur.vigente_hasta is null or ur.vigente_hasta >= current_date)) as vigente
       from seg.usuario_rol ur join seg.rol r on r.id = ur.rol_id
      where ur.usuario_id = $1
      order by vigente desc, ur.vigente_desde desc, ur.id desc`,
    [usuarioId],
  );
  return rows;
}

export async function asignar(
  c: Consulta, usuarioId: number, rol: string, desde: string | null, hasta: string | null, motivo: string | null,
) {
  const { rows } = await c.query<{ id: number }>(
    `insert into seg.usuario_rol (usuario_id, rol_id, vigente_desde, vigente_hasta, motivo)
     select $1, r.id, coalesce($3::date, current_date), $4::date, $5 from seg.rol r where r.codigo = $2 and r.activo
     returning id`,
    [usuarioId, rol, desde, hasta, motivo],
  );
  return rows[0]?.id ?? null;
}

export async function buscarAsignacion(c: Consulta, id: number) {
  const { rows } = await c.query<{ id: number; usuario_id: number; rol: string; vigente_desde: string; vigente_hasta: string | null }>(
    `select ur.id, ur.usuario_id, r.codigo as rol, ur.vigente_desde, ur.vigente_hasta
       from seg.usuario_rol ur join seg.rol r on r.id = ur.rol_id where ur.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** ¿El usuario ya tiene este mismo rol en un rango de fechas que se solapa? */
export async function tieneSolapamiento(
  c: Consulta, usuarioId: number, rol: string, desde: string | null, hasta: string | null,
) {
  const { rows } = await c.query(
    `select 1
       from seg.usuario_rol ur join seg.rol r on r.id = ur.rol_id
      where ur.usuario_id = $1 and r.codigo = $2
        and (ur.vigente_hasta is null or ur.vigente_hasta >= coalesce($3::date, current_date))
        and ($4::date is null or ur.vigente_desde <= $4::date)
      limit 1`,
    [usuarioId, rol, desde, hasta],
  );
  return rows.length > 0;
}

/**
 * Retira un rol desde hoy. Si la asignación empezaba hoy o en el futuro se elimina
 * (la auditoría guarda la fila borrada); si no, se cierra con fecha de ayer para conservar el historial.
 * Devuelve false si la asignación ya estaba vencida.
 */
export async function retirar(c: Consulta, id: number, motivo: string | null): Promise<boolean> {
  const cerrada = await c.query(
    `update seg.usuario_rol
        set vigente_hasta = current_date - 1,
            motivo = coalesce($2, motivo)
      where id = $1 and vigente_desde < current_date and (vigente_hasta is null or vigente_hasta >= current_date)
      returning id`,
    [id, motivo],
  );
  if (cerrada.rows.length) return true;
  const eliminada = await c.query(
    `delete from seg.usuario_rol where id = $1 and vigente_desde >= current_date returning id`,
    [id],
  );
  return eliminada.rows.length > 0;
}

/** Cuántos usuarios activos tienen hoy el rol, sin contar una asignación dada. */
export async function contarVigentes(c: Consulta, rol: string, excluirAsignacionId: number | null, excluirUsuarioId: number | null) {
  const { rows } = await c.query<{ n: number }>(
    `select count(distinct ur.usuario_id)::int as n
       from seg.usuario_rol ur
       join seg.rol r on r.id = ur.rol_id and r.codigo = $1 and r.activo
       join seg.usuario u on u.id = ur.usuario_id and u.activo
       join seg.persona p on p.id = u.persona_id and p.activo
      where ur.vigente_desde <= current_date and (ur.vigente_hasta is null or ur.vigente_hasta >= current_date)
        and ($2::bigint is null or ur.id <> $2) and ($3::bigint is null or ur.usuario_id <> $3)`,
    [rol, excluirAsignacionId, excluirUsuarioId],
  );
  return rows[0].n;
}
