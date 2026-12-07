import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { ErrorApp } from '../utils/errores.js';

export function rutaNoEncontrada(_req: Request, res: Response) {
  res.status(404).json({ error: 'no_encontrado', mensaje: 'Ruta no encontrada.' });
}

/** Convierte cualquier error en una respuesta clara, sin mostrar detalles internos. */
export function manejarErrores(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ErrorApp) {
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
  if (pg?.code === '23505') return res.status(409).json({ error: 'duplicado', mensaje: 'Ya existe un registro con esos datos.' });
  if ((err as { type?: string })?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'datos_invalidos', mensaje: 'El contenido enviado no es válido.' });
  }

  console.error(err);
  res.status(500).json({ error: 'interno', mensaje: 'Ocurrió un error inesperado. Si se repite, avise a TI.' });
}
