import type { Consulta } from '../config/db.js';

export type TipoEvento =
  | 'login_ok' | 'login_fallido' | 'logout' | 'bloqueo' | 'desbloqueo'
  | 'cambio_contrasena' | 'reseteo_contrasena' | 'rol_asignado' | 'rol_retirado'
  | 'acceso_denegado' | 'descarga_archivo' | 'exportacion';

export async function registrar(
  c: Consulta,
  e: { tipo: TipoEvento; usuarioId?: number | null; usuarioIntentado?: string | null; ip?: string | null; agente?: string | null; detalle?: object },
) {
  await c.query(
    `insert into aud.evento_seguridad (usuario_id, usuario_intentado, tipo, ip, agente, detalle)
     values ($1, $2, $3, $4::inet, $5, $6::jsonb)`,
    [e.usuarioId ?? null, e.usuarioIntentado ?? null, e.tipo, e.ip ?? null, e.agente ?? null, JSON.stringify(e.detalle ?? {})],
  );
}
