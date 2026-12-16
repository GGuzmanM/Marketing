import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { ErrorApp } from '../utils/errores.js';
import { logger } from '../utils/logger.js';
import { limpiarIp } from '../utils/validacion.js';

export function rutaNoEncontrada(_req: Request, res: Response) {
  res.status(404).json({ error: 'no_encontrado', mensaje: 'Ruta no encontrada.' });
}

/** Convierte cualquier error en una respuesta clara, sin mostrar detalles internos. */
export function manejarErrores(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ErrorApp) {
    if (err.status >= 500) {
      logger.error('Error de aplicación 5xx', {
        reqId: req.id, metodo: req.method, ruta: req.originalUrl, status: err.status,
        codigo: err.codigo, usuarioId: req.usuario?.id, ip: limpiarIp(req.ip), err,
      });
    }
    return res.status(err.status).json({ error: err.codigo, mensaje: err.message });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'datos_invalidos',
      mensaje: err.issues[0]?.message ?? 'Datos no válidos.',
      campos: err.issues.map(i => ({ campo: i.path.join('.'), mensaje: i.message })),
    });
  }
  const pg = err as { code?: string; message?: string };
  // Reglas de la base de datos (triggers con RAISE, restricciones CHECK y únicos)
  if (pg?.code === 'P0001' || pg?.code === 'P0002' || pg?.code === 'P0003') return res.status(409).json({ error: 'regla', mensaje: pg.message });
  if (pg?.code === '23514' || pg?.code === '23502') {
    return res.status(400).json({ error: 'datos_invalidos', mensaje: 'Los datos no cumplen las reglas del sistema.' });
  }
  // Se eligió algo que ya no existe (o se quiere quitar algo que todavía se usa)
  if (pg?.code === '23503') {
    return res.status(400).json({ error: 'datos_invalidos', mensaje: 'Uno de los datos elegidos no existe o todavía está en uso.' });
  }
  // Clase 22: un valor que la base no puede guardar (fecha imposible, número fuera de rango, texto demasiado largo)
  if (typeof pg?.code === 'string' && /^22[0-9A-Z]{3}$/.test(pg.code)) {
    return res.status(400).json({ error: 'datos_invalidos', mensaje: 'Uno de los datos enviados no es válido.' });
  }
  if (pg?.code === '23505') return res.status(409).json({ error: 'duplicado', mensaje: 'Ya existe un registro con esos datos.' });
  const tipoCuerpo = (err as { type?: string })?.type;
  if (tipoCuerpo === 'entity.parse.failed') {
    return res.status(400).json({ error: 'datos_invalidos', mensaje: 'El contenido enviado no es válido.' });
  }
  if (tipoCuerpo === 'entity.too.large') {
    return res.status(413).json({ error: 'datos_invalidos', mensaje: 'El contenido enviado supera el tamaño permitido.' });
  }

  logger.error('Error no controlado en la API', {
    reqId: req.id, metodo: req.method, ruta: req.originalUrl,
    usuarioId: req.usuario?.id, ip: limpiarIp(req.ip), err,
  });
  res.status(500).json({ error: 'interno', mensaje: 'Ocurrió un error inesperado. Si se repite, avise a TI.' });
}
