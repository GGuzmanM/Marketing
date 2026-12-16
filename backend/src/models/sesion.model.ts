import type { Consulta } from '../config/db.js';

export async function crear(c: Consulta, d: { usuarioId: number; huella: string; horas: number; ip: string | null; agente: string | null }) {
  await c.query(
    `insert into seg.sesion (usuario_id, token_hash, expira_en, ip, agente)
     values ($1, $2, now() + make_interval(hours => $3::int), $4::inet, $5)`,
    [d.usuarioId, d.huella, d.horas, d.ip, d.agente],
  );
}

/**
 * Sesión vigente (no vencida, no revocada, usuario y persona activos).
 * Solo actualiza ultimo_uso si pasaron al menos 5 minutos, evitando bloqueos de fila
 * y contención de escritura en peticiones paralelas (miniaturas, rangos de video, etc.).
 */
export async function buscarVigente(c: Consulta, huella: string): Promise<{ id: string; usuario_id: number } | null> {
  const { rows } = await c.query<{ id: string; usuario_id: number; actualizar: boolean }>(
    `select s.id, s.usuario_id, (s.ultimo_uso < now() - interval '5 minutes') as actualizar
       from seg.sesion s
       join seg.usuario u on u.id = s.usuario_id and u.activo
       join seg.persona p on p.id = u.persona_id and p.activo
      where s.token_hash = $1 and s.revocada_en is null and s.expira_en > now()`,
    [huella],
  );
  const sesion = rows[0];
  if (!sesion) return null;
  if (sesion.actualizar) {
    await c.query(
      `update seg.sesion set ultimo_uso = now()
        where id = $1 and ultimo_uso < now() - interval '5 minutes'`,
      [sesion.id],
    );
  }
  return { id: sesion.id, usuario_id: sesion.usuario_id };
}

export async function revocar(c: Consulta, huella: string) {
  await c.query('update seg.sesion set revocada_en = now() where token_hash = $1 and revocada_en is null', [huella]);
}

/** Cierra las demás sesiones del usuario (por ejemplo, al cambiar la contraseña). */
export async function revocarOtras(c: Consulta, usuarioId: number, huellaActual: string | null) {
  await c.query(
    `update seg.sesion set revocada_en = now()
      where usuario_id = $1 and revocada_en is null and token_hash is distinct from $2`,
    [usuarioId, huellaActual],
  );
}

/** Elimina sesiones vencidas o revocadas hace más de 30 días para evitar crecimiento sin límite. */
export async function limpiarExpiradas(c: Consulta): Promise<number> {
  const { rows } = await c.query<{ total: number }>(
    `with borradas as (
       delete from seg.sesion
        where expira_en < now() - interval '30 days'
           or (revocada_en is not null and revocada_en < now() - interval '30 days')
       returning 1
     )
     select count(*)::int as total from borradas`,
  );
  return rows[0]?.total ?? 0;
}
