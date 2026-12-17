import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { bd } from '../config/db.js';
import { env } from '../config/env.js';
import * as Evento from '../models/eventoSeguridad.model.js';
import { ErrorApp } from '../utils/errores.js';
import { logger } from '../utils/logger.js';
import { limpiarCabecera, limpiarIp } from '../utils/validacion.js';

/**
 * El formulario sin inicio de sesión solo se atiende desde la red de la empresa
 * (RNF-02). RED_INTERNA en .env: lista de rangos separados por coma, por ejemplo
 * "192.168.0.0/16,10.0.0.0/8". Vacío = sin restricción (solo para desarrollo).
 */
export const listaRedInterna = crearLista(env.redInterna);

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
  const v4 = ip.replace(/^::ffff:/i, '');
  const sinZona = v4.replace(/%.*$/, '');
  if (isIPv4(sinZona)) return bl.check(sinZona, 'ipv4');
  if (isIPv6(sinZona)) return bl.check(sinZona, 'ipv6');
  return false;
}

export function soloRedInterna(req: Request, _res: Response, next: NextFunction) {
  if (!ipPermitida(listaRedInterna, req.ip)) {
    const ip = limpiarIp(req.ip);
    logger.warn('Acceso público bloqueado por red interna', { ip, ruta: req.originalUrl, reqId: req.id });
    void Evento.registrar(bd(), {
      tipo: 'acceso_denegado', ip, agente: limpiarCabecera(req.get('user-agent')),
      detalle: { motivo: 'fuera_de_red', ruta: req.originalUrl },
    }).catch(e => logger.debug('No se pudo registrar acceso_denegado', { err: e }));
    throw new ErrorApp(403, 'El formulario de solicitudes solo está disponible desde la red de la empresa.', 'fuera_de_red');
  }
  next();
}
