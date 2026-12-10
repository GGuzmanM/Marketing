import type { Request, Response } from 'express';
import { z } from 'zod';
import { fechaISO } from '../utils/validacion.js';
import { bd } from '../config/db.js';
import * as Aud from '../models/auditoria.model.js';

const fecha = fechaISO;
const vacioANulo = (v: unknown) => (v === '' ? undefined : v);

const esquemaFiltros = z.object({
  tabla: z.preprocess(vacioANulo, z.string().regex(/^[a-z_]+\.[a-z_]+$/).optional()),
  registroId: z.preprocess(vacioANulo, z.string().max(40).optional()),
  usuarioId: z.preprocess(vacioANulo, z.coerce.number().int().positive().optional()),
  tipo: z.preprocess(vacioANulo, z.string().regex(/^[a-z_]+$/).optional()),
  desde: z.preprocess(vacioANulo, fecha.optional()),
  hasta: z.preprocess(vacioANulo, fecha.optional()),
});

// Lectura de auditoría: no cambia nada y se limita a los 500 registros más recientes del filtro
export async function cambios(req: Request, res: Response) {
  const f = esquemaFiltros.parse(req.query);
  res.json({ registros: await Aud.cambios(bd(), { ...f, limite: 500 }) });
}

export async function eventos(req: Request, res: Response) {
  const f = esquemaFiltros.parse(req.query);
  res.json({ registros: await Aud.eventos(bd(), { ...f, limite: 500 }) });
}

export async function opciones(_req: Request, res: Response) {
  const db = bd();
  res.json({ tablas: await Aud.tablas(db), usuarios: await Aud.usuarios(db) });
}
