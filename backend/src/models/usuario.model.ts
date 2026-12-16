import type { Consulta } from '../config/db.js';

export interface UsuarioAcceso {
  id: number;
  persona_id: number;
  usuario: string;
  hash_contrasena: string;
  debe_cambiar_contrasena: boolean;
  intentos_fallidos: number;
  bloqueado_hasta: Date | null;
  activo: boolean;
}

export interface Perfil {
  id: number;
  persona_id: number;
  usuario: string;
  nombres: string;
  apellidos: string;
  area: string | null;
  debe_cambiar_contrasena: boolean;
  roles: string[];
  permisos: string[];
}

export async function buscarPorUsuario(c: Consulta, usuario: string, bloquear = false): Promise<UsuarioAcceso | null> {
  const { rows } = await c.query<UsuarioAcceso>(
    `select u.id, u.persona_id, u.usuario, u.hash_contrasena, u.debe_cambiar_contrasena,
            u.intentos_fallidos, u.bloqueado_hasta, (u.activo and p.activo) as activo
       from seg.usuario u join seg.persona p on p.id = u.persona_id
      where lower(u.usuario) = lower($1)
      ${bloquear ? 'for update of u' : ''}`,
    [usuario],
  );
  return rows[0] ?? null;
}

export async function buscarPorId(c: Consulta, id: number, bloquear = false): Promise<UsuarioAcceso | null> {
  const { rows } = await c.query<UsuarioAcceso>(
    `select id, persona_id, usuario, hash_contrasena, debe_cambiar_contrasena, intentos_fallidos, bloqueado_hasta, activo
       from seg.usuario where id = $1 ${bloquear ? 'for update' : ''}`,
    [id],
  );
  return rows[0] ?? null;
}

/**
 * Registra un intento fallido de forma atómica. Si un bloqueo anterior ya venció,
 * reinicia el contador en 1 (evita re-bloquear al primer error y desbordar smallint).
 */
export async function registrarFallo(c: Consulta, id: number, maxIntentos: number, minutosBloqueo: number) {
  const { rows } = await c.query<{ intentos_fallidos: number; bloqueado: boolean }>(
    `update seg.usuario
        set intentos_fallidos = case
              when bloqueado_hasta is not null and bloqueado_hasta <= now() then 1
              else least(intentos_fallidos + 1, 32000)::smallint
            end,
            bloqueado_hasta = case
              when (case when bloqueado_hasta is not null and bloqueado_hasta <= now() then 1 else intentos_fallidos + 1 end) >= $2
                then now() + make_interval(mins => $3::int)
              else null
            end
      where id = $1
     returning intentos_fallidos, (bloqueado_hasta is not null and bloqueado_hasta > now()) as bloqueado`,
    [id, maxIntentos, minutosBloqueo],
  );
  return rows[0] ?? { intentos_fallidos: 1, bloqueado: false };
}

export async function registrarIngreso(c: Consulta, id: number) {
  await c.query(
    `update seg.usuario set intentos_fallidos = 0, bloqueado_hasta = null, ultimo_acceso_en = now() where id = $1`,
    [id],
  );
}

export async function cambiarContrasena(c: Consulta, id: number, hash: string, debeCambiar = false) {
  await c.query(
    `update seg.usuario set hash_contrasena = $2, debe_cambiar_contrasena = $3 where id = $1`,
    [id, hash, debeCambiar],
  );
}

export async function obtenerPerfil(c: Consulta, id: number): Promise<Perfil | null> {
  const { rows } = await c.query<Omit<Perfil, 'roles' | 'permisos'>>(
    `select u.id, u.persona_id, u.usuario, p.nombres, p.apellidos, a.nombre as area, u.debe_cambiar_contrasena
       from seg.usuario u
       join seg.persona p on p.id = u.persona_id
       left join cat.area a on a.id = p.area_id
      where u.id = $1 and u.activo and p.activo`,
    [id],
  );
  if (!rows.length) return null;
  const vigentes = await c.query<{ rol: string; permiso: string }>(
    'select rol, permiso from rep.v_permisos_vigentes where usuario_id = $1',
    [id],
  );
  return {
    ...rows[0],
    roles: [...new Set(vigentes.rows.map(r => r.rol))].sort(),
    permisos: [...new Set(vigentes.rows.map(r => r.permiso))].sort(),
  };
}

/** Crea persona + usuario + roles. Devuelve el id del usuario. */
export async function crear(
  c: Consulta,
  datos: { usuario: string; hash: string; nombres: string; apellidos: string; correo?: string | null; areaCodigo?: string | null; roles: string[]; motivo?: string },
): Promise<number> {
  const persona = await c.query<{ id: number }>(
    `insert into seg.persona (nombres, apellidos, correo, area_id)
     values ($1, $2, $3, (select id from cat.area where codigo = $4)) returning id`,
    [datos.nombres, datos.apellidos, datos.correo ?? null, datos.areaCodigo ?? null],
  );
  const usuario = await c.query<{ id: number }>(
    `insert into seg.usuario (persona_id, usuario, hash_contrasena, debe_cambiar_contrasena)
     values ($1, $2, $3, true) returning id`,
    [persona.rows[0].id, datos.usuario, datos.hash],
  );
  const id = usuario.rows[0].id;
  for (const rol of [...new Set(datos.roles)]) {
    const r = await c.query(
      `insert into seg.usuario_rol (usuario_id, rol_id, motivo)
       select $1, id, $3 from seg.rol where codigo = $2 and activo returning id`,
      [id, rol, datos.motivo ?? null],
    );
    if (!r.rows.length) throw new Error(`El rol "${rol}" no existe.`);
  }
  return id;
}

/** Crea la cuenta de acceso de una persona que ya existe. */
export async function crearCuenta(c: Consulta, personaId: number, usuario: string, hash: string) {
  const { rows } = await c.query<{ id: number }>(
    `insert into seg.usuario (persona_id, usuario, hash_contrasena, debe_cambiar_contrasena)
     values ($1, $2, $3, true) returning id`,
    [personaId, usuario, hash],
  );
  return rows[0].id;
}

export async function cambiarActivo(c: Consulta, id: number, activo: boolean) {
  await c.query('update seg.usuario set activo = $2 where id = $1', [id, activo]);
}

export async function desbloquear(c: Consulta, id: number) {
  await c.query('update seg.usuario set intentos_fallidos = 0, bloqueado_hasta = null where id = $1', [id]);
}
