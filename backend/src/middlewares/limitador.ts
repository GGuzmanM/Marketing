import type { NextFunction, Request, Response } from 'express';
import { ErrorApp } from '../utils/errores.js';
import { logger } from '../utils/logger.js';
import { limpiarIp } from '../utils/validacion.js';

/**
 * Límite simple de peticiones por IP (en memoria). Suficiente para un solo
 * servidor en la red interna: frena intentos masivos en el login y el formulario.
 */
export function limitador(nombre: string, maximo: number, ventanaMinutos: number) {
  const registros = new Map<string, number[]>();
  const ventana = ventanaMinutos * 60_000;
  let ultimaPoda = Date.now();

  const podar = (ahora: number) => {
    for (const [k, marcas] of registros) {
      const activas = marcas.filter(t => ahora - t < ventana);
      if (activas.length) registros.set(k, activas);
      else registros.delete(k);
    }
    ultimaPoda = ahora;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = limpiarIp(req.ip) ?? req.ip ?? 'desconocida';
    const clave = `${nombre}:${ip}`;
    const ahora = Date.now();
    // Limpieza periódica de entradas vencidas (sin borrar las ventanas vigentes)
    if (ahora - ultimaPoda > Math.max(ventana, 60_000) || registros.size > 5_000) {
      podar(ahora);
      // Tope de seguridad ante ataques con IPs aleatorias: elimina las entradas más antiguas (orden de inserción)
      while (registros.size > 10_000) {
        const primera = registros.keys().next().value;
        if (primera === undefined) break;
        registros.delete(primera);
      }
    }

    const recientes = (registros.get(clave) ?? []).filter(t => ahora - t < ventana);
    if (recientes.length >= maximo) {
      const esperaSeg = Math.max(1, Math.ceil((ventana - (ahora - recientes[0])) / 1000));
      res.setHeader('Retry-After', String(esperaSeg));
      logger.warn('Límite de intentos excedido', { limitador: nombre, ip, reqId: req.id, esperaSeg });
      throw new ErrorApp(429, 'Demasiados intentos seguidos. Espere unos minutos y vuelva a intentar.', 'limite');
    }
    recientes.push(ahora);
    // Re-inserta para mantener orden LRU por actividad reciente
    registros.delete(clave);
    registros.set(clave, recientes);
    next();
  };
}
