import type { Consulta } from '../config/db.js';

export interface Delegacion {
  id: number;
  titular_persona_id: number;
  titular: string;
  delegado_persona_id: number;
  delegado: string;
  alcance: 'todo' | 'tickets' | 'piezas';
  vigente_desde: string;
  vigente_hasta: string | null;
  motivo: string | null;
  activo: boolean;
  vigente: boolean;
}

export async function listar(c: Consulta, soloActivas: boolean, personaId?: number) {
  const { rows } = await c.query<Delegacion>(
    `select d.id, d.titular_persona_id, trim(t.nombres || ' ' || t.apellidos) as titular,
            d.delegado_persona_id, trim(g.nombres || ' ' || g.apellidos) as delegado,
            d.alcance, d.vigente_desde, d.vigente_hasta, d.motivo, d.activo,
            (d.activo and t.activo and g.activo and coalesce(ut.activo, false) and coalesce(ug.activo, false)
              and d.vigente_desde <= current_date and (d.vigente_hasta is null or d.vigente_hasta >= current_date)) as vigente
       from seg.delegacion d
       join seg.persona t on t.id = d.titular_persona_id
       join seg.persona g on g.id = d.delegado_persona_id
       left join seg.usuario ut on ut.persona_id = t.id
       left join seg.usuario ug on ug.persona_id = g.id
      where (not $1::boolean or (d.activo and t.activo and g.activo and (d.vigente_hasta is null or d.vigente_hasta >= current_date)))
        and ($2::bigint is null or d.titular_persona_id = $2 or d.delegado_persona_id = $2)
      order by d.activo desc, d.vigente_desde desc, d.id desc
      limit 500`,
    [soloActivas, personaId ?? null],
  );
  return rows;
}

export async function buscarPorId(c: Consulta, id: number) {
  const { rows } = await c.query<{ id: number; titular_persona_id: number; delegado_persona_id: number; activo: boolean }>(
    `select id, titular_persona_id, delegado_persona_id, activo from seg.delegacion where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function crear(
  c: Consulta,
  d: { titularId: number; delegadoId: number; alcance: string; desde: string | null; hasta: string | null; motivo: string | null },
) {
  const { rows } = await c.query<{ id: number }>(
    `insert into seg.delegacion (titular_persona_id, delegado_persona_id, alcance, vigente_desde, vigente_hasta, motivo)
     values ($1, $2, $3, coalesce($4::date, current_date), $5::date, $6) returning id`,
    [d.titularId, d.delegadoId, d.alcance, d.desde, d.hasta, d.motivo],
  );
  return rows[0].id;
}

export async function anular(c: Consulta, id: number) {
  const r = await c.query('update seg.delegacion set activo = false where id = $1 and activo returning id', [id]);
  return r.rows.length > 0;
}
