import { networkInterfaces } from 'node:os';
import type { Request } from 'express';
import { env } from '../config/env.js';
import { crearLista, ipPermitida } from '../middlewares/redInterna.js';

const SOLO_ESTA_PC = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** IP de esta PC en la red de la empresa (la primera que cae dentro de RED_INTERNA, si está definida). */
export function ipDeRed(): string | null {
  const ips = Object.values(networkInterfaces())
    .flatMap(lista => lista ?? [])
    .filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map(i => i.address);
  const red = crearLista(env.redInterna);
  return ips.find(ip => red && ipPermitida(red, ip)) ?? ips[0] ?? null;
}

/**
 * Dirección con la que otras personas pueden abrir el sistema, para armar enlaces
 * que se comparten (seguimiento de una solicitud). Devuelve null cuando la dirección
 * con la que entró la persona ya sirve para los demás.
 *  - URL_PUBLICA en .env manda siempre.
 *  - Si entró por "localhost" (la propia PC servidor), se usa la IP de red de esta PC.
 */
export function direccionPublica(req: Request): string | null {
  if (env.urlPublica) return env.urlPublica;
  if (!SOLO_ESTA_PC.has(req.hostname)) return null;
  const ip = ipDeRed();
  return ip ? `${req.protocol}://${ip}:${env.puerto}` : null;
}
