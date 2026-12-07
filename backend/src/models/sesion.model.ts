import type { Consulta } from '../config/db.js';

export async function crear(c: Consulta, d: { usuarioId: number; huella: string; horas: number; ip: string | null; agente: string | null }) {
  await c.query(
    `insert into seg.sesion (usuario_id, token_hash, expira_en, ip, agente)
     values ($1, $2, now() + make_interval(hours => $3::int), $4::inet, $5)`,
    [d.usuarioId, d.huella, d.horas, d.ip, d.agente],
  );
}

/** Sesión vigente (no vencida, no revocada, usuario activo). Actualiza su último uso. */
export async function buscarVigente(c: Consulta, huella: string): Promise<{ id: string; usuario_id: number } | null> {
  const { rows } = await c.query<{ id: string; usuario_id: number }>(
    `update seg.sesion s set ultimo_uso = now()
       from seg.usuario u
      where s.token_hash = $1 and s.revocada_en is null and s.expira_en > now()
        and u.id = s.usuario_id and u.activo
     returning s.id, s.usuario_id`,
    [huella],
  );
  return rows[0] ?? null;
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
