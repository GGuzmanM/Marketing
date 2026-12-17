import type { Request, Response } from 'express';
import { z } from 'zod';
import * as Cat from '../services/catalogoAdmin.service.js';
import { limpiarIp } from '../utils/validacion.js';

const clave = z.string().regex(/^[a-z_]{2,30}$/, 'Catálogo no válido.');
const id = z.coerce.number().int().positive();
const cuerpo = z.record(z.string(), z.unknown());

const editor = (req: Request): Cat.Editor => ({ id: req.usuario!.id, permisos: req.usuario!.permisos, ip: limpiarIp(req.ip) });

export async function definiciones(req: Request, res: Response) {
  res.json({ catalogos: await Cat.definiciones(editor(req)) });
}

export async function listar(req: Request, res: Response) {
  res.json(await Cat.listar(clave.parse(req.params.clave), req.query.activos === '1'));
}

export async function crear(req: Request, res: Response) {
  res.status(201).json(await Cat.crear(editor(req), clave.parse(req.params.clave), cuerpo.parse(req.body)));
}

export async function actualizar(req: Request, res: Response) {
  await Cat.actualizar(editor(req), clave.parse(req.params.clave), id.parse(req.params.id), cuerpo.parse(req.body));
  res.json({ ok: true });
}
