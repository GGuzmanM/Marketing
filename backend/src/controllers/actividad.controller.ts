import type { Request, Response } from 'express';
import { z } from 'zod';
import { fechaISO, limpiarIp } from '../utils/validacion.js';
import * as Actividades from '../services/actividad.service.js';
import type { Usuario } from '../services/trabajo.service.js';

const id = z.coerce.number().int().positive();
const opcional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess(v => (v === '' || v === undefined ? null : v), s.nullable());
const fecha = fechaISO;
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida.');
const codigoTrabajo = z.string().trim().regex(/^TR-\d{4}-\d{5}$/i, 'El código tiene la forma TR-2026-00001.');
const estado = z.enum(['programada', 'realizada', 'cancelada'], { error: 'Indique si ya se hizo o está programada.' });

const esquemaActividad = z.object({
  tipoActividadId: z.coerce.number({ error: 'Elija el tipo de actividad.' }).int().positive('Elija el tipo de actividad.'),
  titulo: z.string().trim().min(3, 'Escriba de qué trató (al menos 3 letras).').max(150),
  descripcion: opcional(z.string().trim().max(3000)).default(null),
  trabajoCodigo: opcional(codigoTrabajo).default(null),
  responsablePersonaId: opcional(id).default(null),
  fecha,
  horaInicio: opcional(hora).default(null),
  horaFin: opcional(hora).default(null),
  duracionMin: opcional(z.coerce.number().int().positive('La duración debe ser mayor que cero.').max(1440)).default(null),
  sedeId: opcional(id).default(null),
  lugarId: opcional(id).default(null),
  lugarTexto: opcional(z.string().trim().max(150)).default(null),
  guardarLugar: z.boolean().default(false),
  estado,
  motivoCancelacion: opcional(z.string().trim().max(500)).default(null),
  participantes: z.array(id).max(30).default([]),
  otrasPersonas: opcional(z.string().trim().max(500)).default(null),
  confidencial: z.boolean().default(false),
});

const esquemaFiltros = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  persona: id.optional(),
  tipo: id.optional(),
  estado: z.union([z.string(), z.array(z.string())]).optional()
    .transform(v => (v === undefined ? undefined : (Array.isArray(v) ? v : v.split(',')).flatMap(s => s.split(',')).filter(Boolean)))
    .pipe(z.array(estado).optional()),
  trabajo: codigoTrabajo.optional(),
});

const actual = (req: Request): Usuario => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  roles: req.usuario!.roles,
  permisos: req.usuario!.permisos,
  ip: limpiarIp(req.ip),
});

export async function opciones(_req: Request, res: Response) {
  res.json(await Actividades.opciones());
}

export async function listar(req: Request, res: Response) {
  const f = esquemaFiltros.parse(req.query);
  res.json(await Actividades.listar(actual(req), {
    desde: f.desde ?? null, hasta: f.hasta ?? null, personaId: f.persona ?? null, tipoId: f.tipo ?? null,
    estados: f.estado?.length ? f.estado : null, trabajoCodigo: f.trabajo ?? null,
  }));
}

export async function crear(req: Request, res: Response) {
  res.status(201).json(await Actividades.crear(actual(req), esquemaActividad.parse(req.body)));
}

export async function editar(req: Request, res: Response) {
  res.json(await Actividades.editar(actual(req), id.parse(req.params.id), esquemaActividad.parse(req.body)));
}
