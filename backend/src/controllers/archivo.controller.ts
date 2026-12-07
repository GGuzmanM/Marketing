import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import * as Archivos from '../services/archivo.service.js';
import type { Usuario } from '../services/trabajo.service.js';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Identificador no válido.');
const codigoTrabajo = z.string().trim().regex(/^TR-\d{4}-\d{5}$/i, 'El código tiene la forma TR-2026-00001.');
const codigoTicket = z.string().trim().regex(/^TK-\d{4}-\d{5}$/i, 'El código tiene la forma TK-2026-00001.');
const id = z.coerce.number().int().positive();

const esquemaInicio = z.object({
  nombre: z.string().trim().min(1, 'El archivo no tiene nombre.').max(255),
  tamano: z.number({ error: 'Falta el tamaño del archivo.' }).int().nonnegative(),
  destino: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('version'), trabajo: codigoTrabajo, versionId: id }),
    z.object({ tipo: z.literal('evidencia'), trabajo: codigoTrabajo, versionId: id }),
    z.object({ tipo: z.literal('ticket'), ticket: codigoTicket }),
  ], { error: 'Indique a qué se adjunta el archivo.' }),
});

const actual = (req: Request): Usuario => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  roles: req.usuario!.roles,
  permisos: req.usuario!.permisos,
  ip: req.ip ?? null,
});

export async function almacen(req: Request, res: Response) {
  res.json(await Archivos.estadoAlmacen(req.query.probar === '1'));
}

export async function iniciar(req: Request, res: Response) {
  res.status(201).json(await Archivos.iniciarSubida(actual(req), esquemaInicio.parse(req.body)));
}

export async function estado(req: Request, res: Response) {
  res.json(await Archivos.estadoSubida(actual(req), uuid.parse(req.params.uuid)));
}

/** Termina de leer lo que el navegador está enviando antes de responderle con un rechazo. */
function drenar(req: Request) {
  if (req.readableEnded || req.destroyed) return Promise.resolve();
  return new Promise<void>(listo => {
    req.on('end', listo).on('close', listo).on('error', () => listo());
    req.resume();
  });
}

/** El cuerpo es la parte del archivo tal cual (sin JSON): se escribe a medida que llega. */
export async function parte(req: Request, res: Response) {
  let r: Awaited<ReturnType<typeof Archivos.recibirParte>>;
  try {
    const desde = z.coerce.number().int().nonnegative().parse(req.query.desde);
    r = await Archivos.recibirParte(actual(req), uuid.parse(req.params.uuid), desde, req);
  } catch (e) {
    await drenar(req);
    throw e;
  }
  if (!r.ok) {
    await drenar(req);
    return res.status(409).json({ error: 'desfase', mensaje: 'La subida continúa desde otro punto.', recibido: r.recibido });
  }
  res.json({ recibido: r.recibido });
}

export async function terminar(req: Request, res: Response) {
  res.json(await Archivos.terminarSubida(actual(req), uuid.parse(req.params.uuid)));
}

export async function cancelar(req: Request, res: Response) {
  res.json(await Archivos.cancelarSubida(actual(req), uuid.parse(req.params.uuid)));
}

function enviar(modo: 'ver' | 'miniatura') {
  return async (req: Request, res: Response, next: NextFunction) => {
    const a = await Archivos.abrir(actual(req), uuid.parse(req.params.uuid), modo === 'ver' && req.query.descargar === '1' ? 'descargar' : modo);
    res.type(a.mime);
    res.setHeader('Content-Disposition', `${a.adjunto ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
    // El contenido de un archivo no cambia nunca (cada subida tiene su propio identificador)
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(a.ruta, { dotfiles: 'allow', acceptRanges: true, lastModified: false }, err => {
      if (!err) return;
      // Cortes del lado del navegador (cerrar la pestaña, saltar en el video) no son errores
      if (res.headersSent) return res.destroy();
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return res.status(404).json({ error: 'no_encontrado', mensaje: 'El archivo no está en la NAS. Avise a TI.' });
      }
      next(err);
    });
  };
}
export const ver = enviar('ver');
export const miniatura = enviar('miniatura');

export async function eliminar(req: Request, res: Response) {
  res.json(await Archivos.eliminar(actual(req), uuid.parse(req.params.uuid)));
}
