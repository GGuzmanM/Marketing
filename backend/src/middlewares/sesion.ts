import type { NextFunction, Request, Response } from 'express';
import { validarSesion } from '../services/auth.service.js';
import type { Perfil } from '../models/usuario.model.js';
import { env } from '../config/env.js';
import { ErrorApp, noAutorizado, prohibido } from '../utils/errores.js';

export const COOKIE_SESION = 'mkt_sesion';

export type UsuarioSesion = Perfil & { huella: string };

declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioSesion;
    }
  }
}

export function opcionesCookie(horas: number) {
  return {
    httpOnly: true,
    secure: env.cookieSegura,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: horas * 3600 * 1000,
  };
}

/** Carga el usuario si hay una sesión válida (no exige sesión). */
export async function cargarSesion(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_SESION];
  if (typeof token === 'string' && token) {
    const usuario = await validarSesion(token);
    if (usuario) req.usuario = usuario;
  }
  next();
}

/** Solo para ver el perfil y cambiar la contraseña: admite una contraseña temporal sin cambiar. */
export function requiereSesionAunTemporal(req: Request, _res: Response, next: NextFunction) {
  if (!req.usuario) throw noAutorizado();
  next();
}

/** Con contraseña temporal no se puede usar nada más hasta cambiarla (también en el servidor). */
function exigirContrasenaDefinitiva(req: Request) {
  if (req.usuario!.debe_cambiar_contrasena) {
    throw new ErrorApp(403, 'Debe cambiar su contraseña temporal antes de continuar.', 'debe_cambiar_contrasena');
  }
}

export function requiereSesion(req: Request, _res: Response, next: NextFunction) {
  if (!req.usuario) throw noAutorizado();
  exigirContrasenaDefinitiva(req);
  next();
}

/** Exige al menos uno de los permisos indicados. */
export function requierePermiso(...permisos: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.usuario) throw noAutorizado();
    exigirContrasenaDefinitiva(req);
    if (!permisos.some(p => req.usuario!.permisos.includes(p))) throw prohibido();
    next();
  };
}

/** Datos de origen para auditoría. */
export const origen = (req: Request) => ({
  ip: req.ip ?? null,
  agente: req.get('user-agent')?.slice(0, 300) ?? null,
});
