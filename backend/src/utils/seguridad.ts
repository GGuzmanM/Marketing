import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

/** Costo de bcrypt acordado en el diseño de la base (seg.usuario.hash_contrasena). */
const COSTO = 12;

export const hashContrasena = (texto: string) => bcrypt.hash(texto, COSTO);
export const verificarContrasena = (texto: string, hash: string) => bcrypt.compare(texto, hash);

/** Hash de relleno para comparar aunque el usuario no exista (evita adivinar usuarios por el tiempo de respuesta). */
export const HASH_RELLENO = bcrypt.hashSync('relleno-no-valido', COSTO);

/** Token de sesión aleatorio (va en la cookie) y su huella (va en la base). */
export function nuevoToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, huella: huellaToken(token) };
}
export const huellaToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Contraseña temporal legible para entregar por separado (se cambia al primer ingreso). */
export function contrasenaTemporal() {
  return randomBytes(9).toString('base64url');
}

/** Reglas mínimas para una contraseña nueva. Devuelve el problema o null. */
export function problemaContrasena(nueva: string, usuario: string): string | null {
  if (nueva.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (!/[a-zA-Z]/.test(nueva) || !/\d/.test(nueva)) return 'La contraseña debe tener letras y números.';
  if (nueva.toLowerCase().includes(usuario.toLowerCase())) return 'La contraseña no puede contener el nombre de usuario.';
  return null;
}
