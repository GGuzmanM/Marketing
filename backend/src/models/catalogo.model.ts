import type { Consulta } from '../config/db.js';

export interface ItemCatalogo { id: number; codigo: string; nombre: string }

/** Áreas activas. Con soloSolicitantes se omiten Marketing y sus subáreas. */
export async function areas(c: Consulta, soloSolicitantes = false) {
  const { rows } = await c.query<ItemCatalogo & { es_marketing: boolean }>(
    `select id, codigo, nombre, es_marketing from cat.area
      where activo and ($1::boolean = false or not es_marketing)
      order by orden, nombre`,
    [soloSolicitantes],
  );
  return rows;
}

export async function sedes(c: Consulta) {
  const { rows } = await c.query<ItemCatalogo & { tipo: string }>(
    `select id, codigo, nombre, tipo from cat.sede where activo order by nombre`,
  );
  return rows;
}

export async function tiposPieza(c: Consulta) {
  const { rows } = await c.query<ItemCatalogo & { grupo: string; area: string }>(
    `select t.id, t.codigo, t.nombre, t.grupo, a.codigo as area
       from cat.tipo_pieza t join cat.area a on a.id = t.area_id
      where t.activo and a.activo order by t.orden, t.nombre`,
  );
  return rows;
}

/** Personas activas de Marketing (para elegir responsable de una solicitud). */
export async function responsables(c: Consulta) {
  const { rows } = await c.query<{ id: number; nombre: string; area: string }>(
    `select p.id, trim(p.nombres || ' ' || p.apellidos) as nombre, a.nombre as area
       from seg.persona p join cat.area a on a.id = p.area_id
      where p.activo and a.es_marketing and a.activo
      order by a.orden, p.nombres, p.apellidos`,
  );
  return rows;
}

export async function motivos(c: Consulta) {
  const { rows } = await c.query<{ id: number; tipo: 'correccion' | 'rechazo' | 'descarte'; nombre: string }>(
    `select id, tipo, nombre from cat.motivo where activo order by tipo, nombre`,
  );
  return rows;
}

export async function canales(c: Consulta) {
  const { rows } = await c.query<{ id: number; nombre: string; tipo: string }>(
    `select id, nombre, tipo from cat.canal where activo order by nombre`,
  );
  return rows;
}

export async function esPersonaDeMarketing(c: Consulta, personaId: number) {
  const { rows } = await c.query(
    `select 1 from seg.persona p join cat.area a on a.id = p.area_id where p.id = $1 and p.activo and a.es_marketing and a.activo`,
    [personaId],
  );
  return rows.length > 0;
}

export async function personaActiva(c: Consulta, personaId: number) {
  const { rows } = await c.query('select 1 from seg.persona where id = $1 and activo', [personaId]);
  return rows.length > 0;
}

export async function grupoTipoPieza(c: Consulta, tipoPiezaId: number) {
  const { rows } = await c.query<{ grupo: string }>('select grupo from cat.tipo_pieza where id = $1 and activo', [tipoPiezaId]);
  return rows[0]?.grupo ?? null;
}

export async function sedeActiva(c: Consulta, sedeId: number) {
  const { rows } = await c.query('select 1 from cat.sede where id = $1 and activo', [sedeId]);
  return rows.length > 0;
}

export async function personasActivas(c: Consulta, ids: number[]) {
  if (!ids.length) return [];
  const { rows } = await c.query<{ id: number }>('select id from seg.persona where id = any($1::bigint[]) and activo', [ids]);
  return rows.map(r => Number(r.id));
}
