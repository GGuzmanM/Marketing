import type { Request, Response } from 'express';
import { z } from 'zod';
import * as Auth from '../services/auth.service.js';
import { COOKIE_SESION, opcionesBorrarCookie, opcionesCookie, origen } from '../middlewares/sesion.js';

const esquemaLogin = z.object({
  usuario: z.string().trim().min(1, 'Escriba su usuario.').max(100),
  contrasena: z.string().min(1, 'Escriba su contraseña.').max(200),
});

const esquemaCambio = z.object({
  actual: z.string().min(1, 'Escriba su contraseña actual.').max(200),
  nueva: z.string().min(1, 'Escriba la contraseña nueva.').max(200),
});

/** Perfil que recibe el navegador (sin la huella de la sesión). */
const publico = ({ huella: _h, ...perfil }: Record<string, unknown>) => perfil;

export async function login(req: Request, res: Response) {
  const { usuario, contrasena } = esquemaLogin.parse(req.body);
  const { token, horas, perfil } = await Auth.iniciarSesion(usuario, contrasena, origen(req));
  res.cookie(COOKIE_SESION, token, opcionesCookie(horas));
  res.json({ usuario: perfil });
}

export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE_SESION];
  if (req.usuario && token) await Auth.cerrarSesion(token, req.usuario.id, origen(req));
  res.clearCookie(COOKIE_SESION, opcionesBorrarCookie());
  res.json({ ok: true });
}

export function yo(req: Request, res: Response) {
  res.json({ usuario: publico(req.usuario as unknown as Record<string, unknown>) });
}

export async function cambiarContrasena(req: Request, res: Response) {
  const { actual, nueva } = esquemaCambio.parse(req.body);
  await Auth.cambiarContrasena(req.usuario!.id, actual, nueva, req.usuario!.huella, origen(req));
  res.json({ ok: true, mensaje: 'Contraseña actualizada.' });
}
