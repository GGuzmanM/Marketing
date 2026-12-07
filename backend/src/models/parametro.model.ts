import type { Consulta } from '../config/db.js';

/** Lee un parámetro de cfg.parametro (valor JSON). */
export async function obtenerParametro<T>(c: Consulta, clave: string, porDefecto: T): Promise<T> {
  const { rows } = await c.query<{ valor: T }>('select valor from cfg.parametro where clave = $1', [clave]);
  return rows.length ? rows[0].valor : porDefecto;
}
