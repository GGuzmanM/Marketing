import type { Request, Response } from 'express';
import { z } from 'zod';
import { fechaISO } from '../utils/validacion.js';
import * as Usuarios from '../services/usuario.service.js';
import { prohibido } from '../utils/errores.js';

const id = z.coerce.number().int().positive();
const opcional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess(v => (v === '' || v === undefined ? null : v), s.nullable());
const fecha = fechaISO;
const motivo = opcional(z.string().trim().max(500));

const esquemaPersona = z.object({
  nombres: z.string().trim().min(2, 'Escriba los nombres.').max(80),
  apellidos: z.string().trim().max(80).default(''),
  correo: opcional(z.email('Correo no válido.').trim().toLowerCase().max(120)),
  telefono: opcional(z.string().trim().max(30)),
  areaId: opcional(id),
  sedeId: opcional(id),
  cargo: opcional(z.string().trim().max(80)),
  esExterno: z.boolean().default(false),
});

const esquemaCuenta = z.object({
  usuario: z.string().trim().toLowerCase()
    .regex(/^[a-z0-9._-]{3,40}$/, 'El usuario debe tener de 3 a 40 letras, números, punto, guion o guion bajo.'),
  roles: z.array(z.string().trim().min(2)).min(1, 'Asigne al menos un rol.'),
});

const esquemaRol = z.object({
  rol: z.string().trim().min(2),
  desde: opcional(fecha),
  hasta: opcional(fecha),
  motivo,
});

const esquemaDelegacion = z.object({
  titularId: id,
  delegadoId: id,
  alcance: z.enum(['todo', 'tickets', 'piezas']).default('todo'),
  desde: opcional(fecha),
  hasta: opcional(fecha),
  motivo,
});

const admin = (req: Request): Usuarios.Admin => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  ip: req.ip ?? null,
  agente: req.get('user-agent')?.slice(0, 300) ?? null,
});

export async function listar(req: Request, res: Response) {
  const f = z.object({ texto: z.string().trim().max(100).optional(), inactivos: z.string().optional() }).parse(req.query);
  res.json({
    personas: await Usuarios.listarPersonas({ texto: f.texto, incluirInactivos: f.inactivos === '1' }),
    ...(await Usuarios.opciones()),
  });
}

export async function opciones(_req: Request, res: Response) {
  res.json(await Usuarios.opciones());
}

export async function detalle(req: Request, res: Response) {
  res.json(await Usuarios.detallePersona(id.parse(req.params.id)));
}

export async function crear(req: Request, res: Response) {
  const datos = esquemaPersona.parse(req.body);
  const cuenta = req.body?.cuenta ? esquemaCuenta.parse(req.body.cuenta) : null;
  res.status(201).json(await Usuarios.crearPersona(admin(req), datos, cuenta));
}

export async function actualizar(req: Request, res: Response) {
  const datos = esquemaPersona.extend({ activo: z.boolean() }).parse(req.body);
  await Usuarios.actualizarPersona(admin(req), id.parse(req.params.id), datos);
  res.json({ ok: true });
}

export async function crearCuenta(req: Request, res: Response) {
  res.status(201).json(await Usuarios.crearCuenta(admin(req), id.parse(req.params.id), esquemaCuenta.parse(req.body)));
}

export async function estadoCuenta(req: Request, res: Response) {
  const d = z.object({ activo: z.boolean(), motivo }).parse(req.body);
  await Usuarios.cambiarEstadoCuenta(admin(req), id.parse(req.params.id), d.activo, d.motivo);
  res.json({ ok: true });
}

export async function asignarRol(req: Request, res: Response) {
  res.status(201).json(await Usuarios.asignarRol(admin(req), id.parse(req.params.id), esquemaRol.parse(req.body)));
}

export async function retirarRol(req: Request, res: Response) {
  const d = z.object({ motivo }).parse(req.body ?? {});
  await Usuarios.retirarRol(admin(req), id.parse(req.params.id), id.parse(req.params.asignacion), d.motivo);
  res.json({ ok: true });
}

export async function reiniciarContrasena(req: Request, res: Response) {
  res.json(await Usuarios.reiniciarContrasena(admin(req), id.parse(req.params.id)));
}

export async function desbloquear(req: Request, res: Response) {
  await Usuarios.desbloquear(admin(req), id.parse(req.params.id));
  res.json({ ok: true });
}

// Delegaciones: TI administra todas; quien aprueba puede delegar lo suyo.
const gestionaUsuarios = (req: Request) => req.usuario!.permisos.includes('usuario.gestionar');

export async function listarDelegaciones(req: Request, res: Response) {
  const todas = await Usuarios.listarDelegaciones(req.query.activas === '1');
  const pid = req.usuario!.persona_id;
  res.json({
    delegaciones: gestionaUsuarios(req) ? todas : todas.filter(d => d.titular_persona_id === pid || d.delegado_persona_id === pid),
  });
}

export async function crearDelegacion(req: Request, res: Response) {
  const d = esquemaDelegacion.parse(req.body);
  if (!gestionaUsuarios(req) && d.titularId !== req.usuario!.persona_id) throw prohibido('Solo puede delegar sus propias aprobaciones.');
  res.status(201).json(await Usuarios.crearDelegacion(admin(req), d));
}

export async function anularDelegacion(req: Request, res: Response) {
  const delegacionId = id.parse(req.params.id);
  if (!gestionaUsuarios(req)) {
    const propias = await Usuarios.listarDelegaciones(true);
    if (!propias.some(d => d.id === delegacionId && d.titular_persona_id === req.usuario!.persona_id)) throw prohibido();
  }
  await Usuarios.anularDelegacion(admin(req), delegacionId, z.object({ motivo }).parse(req.body ?? {}).motivo);
  res.json({ ok: true });
}
