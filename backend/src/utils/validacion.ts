import { isIP } from 'node:net';
import type { Request } from 'express';
import { z } from 'zod';

/** ¿Existe ese día en el calendario? "2027-02-31" tiene la forma correcta pero no existe. */
export function fechaExiste(v: string) {
  const [a, m, d] = v.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && a <= 2200 && f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Fecha en formato AAAA-MM-DD que además existe en el calendario. */
export const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida.').refine(fechaExiste, 'Esa fecha no existe en el calendario.');

/** Fecha de hoy en hora de Lima (AAAA-MM-DD). */
export const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

/** ¿Algún texto de lo recibido trae el carácter nulo? La base de datos no lo acepta en ningún texto. */
export function traeNulo(v: unknown, nivel = 0): boolean {
  if (typeof v === 'string') return v.includes('\u0000');
  if (!v || typeof v !== 'object' || nivel > 12) return false;
  return Object.entries(v).some(([k, x]) => k.includes('\u0000') || traeNulo(x, nivel + 1));
}

/** Escapa comodines de LIKE/ILIKE (%, _, \) para que se busquen de forma literal. */
export const escaparLike = (texto: string) => texto.replace(/[\\%_]/g, '\\$&');

/** Limpia una IP de Express para que PostgreSQL ::inet siempre la acepte (sin sufijo %zona IPv6). */
export function limpiarIp(ip: string | undefined | null): string | null {
  if (!ip) return null;
  const sinZona = ip.replace(/%.*$/, '').trim();
  const limpia = sinZona.startsWith('::ffff:') ? sinZona.slice(7) : sinZona;
  return isIP(limpia) ? limpia : null;
}

/** Quita el carácter nulo y recorta un texto proveniente de cabeceras HTTP. */
export const limpiarCabecera = (valor: string | undefined, max = 300): string | null => {
  if (!valor) return null;
  const limpio = valor.replace(/\u0000/g, '').trim().slice(0, max);
  return limpio || null;
};

/**
 * Drena un cuerpo binario con tope de bytes y tiempo antes de responder un error,
 * evitando que un cliente malicioso o lento mantenga el socket abierto indefinidamente.
 */
export function drenar(req: Request, maxBytes = 16 * 1024 * 1024, timeoutMs = 5000): Promise<void> {
  if (req.readableEnded || req.destroyed) return Promise.resolve();
  return new Promise<void>(listo => {
    let bytes = 0;
    let cerrado = false;
    const terminar = (destruir = false) => {
      if (cerrado) return;
      cerrado = true;
      clearTimeout(temporizador);
      req.off('data', alDato);
      req.off('end', alFin);
      req.off('close', alFin);
      req.off('error', alFin);
      if (destruir && !req.destroyed) req.destroy();
      listo();
    };
    const alFin = () => terminar(false);
    const alDato = (trozo: Buffer) => {
      bytes += trozo.length;
      if (bytes > maxBytes) terminar(true);
    };
    const temporizador = setTimeout(() => terminar(true), timeoutMs);
    temporizador.unref?.();
    req.on('data', alDato);
    req.on('end', alFin);
    req.on('close', alFin);
    req.on('error', alFin);
    req.resume();
  });
}
