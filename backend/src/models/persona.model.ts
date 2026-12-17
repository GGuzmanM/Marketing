import type { Consulta } from '../config/db.js';
import { escaparLike } from '../utils/validacion.js';

export interface PersonaListado {
  id: number;
  nombres: string;
  apellidos: string;
  correo: string | null;
  area: string | null;
  sede: string | null;
  cargo: string | null;
  es_externo: boolean;
  activo: boolean;
  usuario_id: number | null;
  usuario: string | null;
  cuenta_activa: boolean | null;
  bloqueado: boolean;
  debe_cambiar_contrasena: boolean | null;
  ultimo_acceso_en: Date | null;
  roles: string[];
}

/** Personas con su cuenta (si tiene) y sus roles vigentes hoy. */
export async function listar(c: Consulta, f: { texto?: string; incluirInactivos?: boolean }) {
  const patron = f.texto ? `%${escaparLike(f.texto)}%` : null;
  const { rows } = await c.query<PersonaListado>(
    `select p.id, p.nombres, p.apellidos, p.correo, a.nombre as area, s.nombre as sede, p.cargo, p.es_externo, p.activo,
            u.id as usuario_id, u.usuario, u.activo as cuenta_activa,
            coalesce(u.bloqueado_hasta > now(), false) as bloqueado, u.debe_cambiar_contrasena, u.ultimo_acceso_en,
            coalesce((select array_agg(distinct r.codigo order by r.codigo)
                        from seg.usuario_rol ur join seg.rol r on r.id = ur.rol_id and r.activo
                       where ur.usuario_id = u.id and ur.vigente_desde <= current_date
                         and (ur.vigente_hasta is null or ur.vigente_hasta >= current_date)), '{}') as roles
       from seg.persona p
       left join seg.usuario u on u.persona_id = p.id
       left join cat.area a on a.id = p.area_id
       left join cat.sede s on s.id = p.sede_id
      where ($1::boolean or p.activo)
        and ($2::text is null or p.nombres || ' ' || p.apellidos ilike $2 escape '\\'
             or u.usuario ilike $2 escape '\\' or p.correo ilike $2 escape '\\')
      order by p.activo desc, p.nombres, p.apellidos`,
    [!!f.incluirInactivos, patron],
  );
  return rows;
}

export interface PersonaDetalle {
  id: number;
  nombres: string;
  apellidos: string;
  correo: string | null;
  telefono: string | null;
  area_id: number | null;
  sede_id: number | null;
  cargo: string | null;
  es_externo: boolean;
  activo: boolean;
  usuario_id: number | null;
  usuario: string | null;
  cuenta_activa: boolean | null;
  bloqueado_hasta: Date | null;
  debe_cambiar_contrasena: boolean | null;
  ultimo_acceso_en: Date | null;
}

export async function buscar(c: Consulta, id: number) {
  const { rows } = await c.query<PersonaDetalle>(
    `select p.id, p.nombres, p.apellidos, p.correo, p.telefono, p.area_id, p.sede_id, p.cargo, p.es_externo, p.activo,
            u.id as usuario_id, u.usuario, u.activo as cuenta_activa, u.bloqueado_hasta, u.debe_cambiar_contrasena,
            u.ultimo_acceso_en
       from seg.persona p left join seg.usuario u on u.persona_id = p.id
      where p.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export interface DatosPersona {
  nombres: string;
  apellidos: string;
  correo: string | null;
  telefono: string | null;
  areaId: number | null;
  sedeId: number | null;
  cargo: string | null;
  esExterno: boolean;
}

export async function crear(c: Consulta, d: DatosPersona) {
  const { rows } = await c.query<{ id: number }>(
    `insert into seg.persona (nombres, apellidos, correo, telefono, area_id, sede_id, cargo, es_externo)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [d.nombres, d.apellidos, d.correo, d.telefono, d.areaId, d.sedeId, d.cargo, d.esExterno],
  );
  return rows[0].id;
}

export async function actualizar(c: Consulta, id: number, d: DatosPersona & { activo: boolean }) {
  await c.query(
    `update seg.persona set nombres = $2, apellidos = $3, correo = $4, telefono = $5, area_id = $6, sede_id = $7,
            cargo = $8, es_externo = $9, activo = $10
      where id = $1`,
    [id, d.nombres, d.apellidos, d.correo, d.telefono, d.areaId, d.sedeId, d.cargo, d.esExterno, d.activo],
  );
}
