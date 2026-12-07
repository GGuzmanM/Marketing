import type { NextFunction, Request, Response } from 'express';
import { ErrorApp } from '../utils/errores.js';

/**
 * Límite simple de peticiones por IP (en memoria). Suficiente para un solo
 * servidor en la red interna: frena intentos masivos en el login y el formulario.
 */
export function limitador(nombre: string, maximo: number, ventanaMinutos: number) {
  const registros = new Map<string, number[]>();
  const ventana = ventanaMinutos * 60_000;
  return (req: Request, _res: Response, next: NextFunction) => {
    const clave = `${nombre}:${req.ip}`;
    const ahora = Date.now();
    const recientes = (registros.get(clave) ?? []).filter(t => ahora - t < ventana);
    if (recientes.length >= maximo) {
      throw new ErrorApp(429, 'Demasiados intentos seguidos. Espere unos minutos y vuelva a intentar.', 'limite');
    }
    recientes.push(ahora);
    registros.set(clave, recientes);
    if (registros.size > 10_000) registros.clear();
    next();
  };
}
