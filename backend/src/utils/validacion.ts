import { z } from 'zod';

/** ¿Existe ese día en el calendario? "2027-02-31" tiene la forma correcta pero no existe. */
export function fechaExiste(v: string) {
  const [a, m, d] = v.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && a <= 2200 && f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Fecha en formato AAAA-MM-DD que además existe en el calendario. */
export const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida.').refine(fechaExiste, 'Esa fecha no existe en el calendario.');

/** ¿Algún texto de lo recibido trae el carácter nulo? La base de datos no lo acepta en ningún texto. */
export function traeNulo(v: unknown, nivel = 0): boolean {
  if (typeof v === 'string') return v.includes('\u0000');
  if (!v || typeof v !== 'object' || nivel > 12) return false;
  return Object.entries(v).some(([k, x]) => k.includes('\u0000') || traeNulo(x, nivel + 1));
}
