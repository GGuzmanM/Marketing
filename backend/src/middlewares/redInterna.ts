import { BlockList, isIPv4 } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ErrorApp } from '../utils/errores.js';

/**
 * El formulario sin inicio de sesión solo se atiende desde la red de la empresa
 * (RNF-02). RED_INTERNA en .env: lista de rangos separados por coma, por ejemplo
 * "192.168.0.0/16,10.0.0.0/8". Vacío = sin restricción (solo para desarrollo).
 */
const lista = crearLista(env.redInterna);

export function crearLista(rangos: string[]) {
  if (!rangos.length) return null;
  const bl = new BlockList();
  for (const rango of rangos) {
    const [red, bits] = rango.split('/');
    const tipo = isIPv4(red) ? 'ipv4' : 'ipv6';
    if (bits) bl.addSubnet(red, Number(bits), tipo);
    else bl.addAddress(red, tipo);
  }
  return bl;
}

export function ipPermitida(bl: BlockList | null, ip: string | undefined) {
  if (!bl) return true;
  if (!ip) return false;
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  return isIPv4(v4) ? bl.check(v4, 'ipv4') : bl.check(ip, 'ipv6');
}

export function soloRedInterna(req: Request, _res: Response, next: NextFunction) {
  if (!ipPermitida(lista, req.ip)) {
    throw new ErrorApp(403, 'El formulario de solicitudes solo está disponible desde la red de la empresa.', 'fuera_de_red');
  }
  next();
}
