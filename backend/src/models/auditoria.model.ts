import type { Consulta } from '../config/db.js';

export interface FiltrosAuditoria {
  tabla?: string;       // 'esquema.tabla'
  registroId?: string;
  usuarioId?: number;
  desde?: string;       // fecha AAAA-MM-DD (hora de Lima)
  hasta?: string;
  limite: number;
}

const rango = `($3::date is null or ocurrido_en >= ($3::date)::timestamp at time zone 'America/Lima')
           and ($4::date is null or ocurrido_en < ($4::date + 1)::timestamp at time zone 'America/Lima')`;

export async function cambios(c: Consulta, f: FiltrosAuditoria) {
  const [esquema, tabla] = f.tabla?.split('.') ?? [];
  const { rows } = await c.query(
    `select r.id, r.esquema || '.' || r.tabla as tabla, r.registro_id, r.operacion, r.campos_cambiados,
            r.datos_antes, r.datos_despues, r.ip::text as ip, r.ocurrido_en,
            u.usuario, nullif(trim(p.nombres || ' ' || p.apellidos), '') as nombre
       from aud.registro_cambio r
       left join seg.usuario u on u.id = r.usuario_id
       left join seg.persona p on p.id = u.persona_id
      where ($1::text is null or (r.esquema = $1 and r.tabla = $2))
        and ($5::text is null or r.registro_id = $5)
        and ($6::bigint is null or r.usuario_id = $6)
        and ${rango.replaceAll('ocurrido_en', 'r.ocurrido_en')}
      order by r.ocurrido_en desc, r.id desc
      limit $7`,
    [esquema ?? null, tabla ?? null, f.desde ?? null, f.hasta ?? null, f.registroId ?? null, f.usuarioId ?? null, f.limite],
  );
  return rows;
}

export async function eventos(c: Consulta, f: FiltrosAuditoria & { tipo?: string }) {
  const { rows } = await c.query(
    `select e.id, e.tipo, e.usuario_intentado, e.ip::text as ip, e.agente, e.detalle, e.ocurrido_en,
            u.usuario, nullif(trim(p.nombres || ' ' || p.apellidos), '') as nombre
       from aud.evento_seguridad e
       left join seg.usuario u on u.id = e.usuario_id
       left join seg.persona p on p.id = u.persona_id
      where ($1::text is null or e.tipo = $1)
        and ($2::bigint is null or e.usuario_id = $2)
        and ${rango.replaceAll('ocurrido_en', 'e.ocurrido_en')}
      order by e.ocurrido_en desc, e.id desc
      limit $5`,
    [f.tipo ?? null, f.usuarioId ?? null, f.desde ?? null, f.hasta ?? null, f.limite],
  );
  return rows;
}

/** Tablas que tienen registros de auditoría (para el filtro). */
export async function tablas(c: Consulta) {
  const { rows } = await c.query<{ tabla: string }>(
    `select distinct esquema || '.' || tabla as tabla from aud.registro_cambio order by 1`);
  return rows.map(r => r.tabla);
}

export async function usuarios(c: Consulta) {
  const { rows } = await c.query<{ id: number; nombre: string }>(
    `select u.id, u.usuario || ' — ' || trim(p.nombres || ' ' || p.apellidos) as nombre
       from seg.usuario u join seg.persona p on p.id = u.persona_id order by u.usuario`);
  return rows;
}
