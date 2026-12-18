import type { Request, Response } from 'express';
import { z } from 'zod';
import * as Reportes from '../services/reporte.service.js';
import type { Usuario } from '../services/trabajo.service.js';
import { fechaISO, limpiarIp } from '../utils/validacion.js';

const id = z.coerce.number().int().positive('Persona no válida.');
const esquemaPeriodo = z.object({ desde: fechaISO.optional(), hasta: fechaISO.optional() });

const actual = (req: Request): Usuario => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  roles: req.usuario!.roles,
  permisos: req.usuario!.permisos,
  ip: limpiarIp(req.ip),
});

export async function personas(req: Request, res: Response) {
  res.json(await Reportes.personas(actual(req)));
}

export async function equipo(req: Request, res: Response) {
  res.json(await Reportes.equipo(actual(req), esquemaPeriodo.parse(req.query)));
}

export async function dePersona(req: Request, res: Response) {
  res.json(await Reportes.dePersona(actual(req), id.parse(req.params.id), esquemaPeriodo.parse(req.query)));
}
