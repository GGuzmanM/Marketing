import { bd, conContexto } from '../config/db.js';
import * as Usuario from '../models/usuario.model.js';
import * as Sesion from '../models/sesion.model.js';
import * as Evento from '../models/eventoSeguridad.model.js';
import { obtenerParametro } from '../models/parametro.model.js';
import { ErrorApp, invalido, noAutorizado } from '../utils/errores.js';
import {
  HASH_RELLENO, hashContrasena, huellaToken, nuevoToken, problemaContrasena, verificarContrasena,
} from '../utils/seguridad.js';

/** Intentos fallidos seguidos antes de bloquear y minutos de bloqueo. */
export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 15;

interface Origen { ip: string | null; agente: string | null }

const MENSAJE_FALLO = 'Usuario o contraseña incorrectos.';

export async function iniciarSesion(usuario: string, contrasena: string, origen: Origen) {
  // 1. Lectura + bcrypt fuera de la transacción para no retener conexiones del pool (~250ms CPU).
  const previo = await Usuario.buscarPorUsuario(bd(), usuario);
  // Se compara siempre, exista o no el usuario, para no revelar cuáles existen.
  const correcta = await verificarContrasena(contrasena, previo?.hash_contrasena ?? HASH_RELLENO);

  // 2. Transacción corta con bloqueo de fila (FOR UPDATE) para evitar carreras TOCTOU en el bloqueo.
  const resultado = await conContexto({ ip: origen.ip }, async c => {
    const u = await Usuario.buscarPorUsuario(c, usuario, true);
    if (!u || !u.activo) {
      await Evento.registrar(c, { tipo: 'login_fallido', usuarioIntentado: usuario, ...origen, detalle: { motivo: u ? 'inactivo' : 'no_existe' } });
      return { error: new ErrorApp(401, MENSAJE_FALLO, 'credenciales') };
    }
    if (u.bloqueado_hasta && u.bloqueado_hasta > new Date()) {
      await Evento.registrar(c, { tipo: 'login_fallido', usuarioId: u.id, usuarioIntentado: usuario, ...origen, detalle: { motivo: 'bloqueado' } });
      return { error: bloqueado() };
    }
    // Si la contraseña cambió justo entre la lectura y el bloqueo, se rechaza con seguridad
    const valida = correcta && previo?.hash_contrasena === u.hash_contrasena;
    if (!valida) {
      const { bloqueado: bloqueo } = await Usuario.registrarFallo(c, u.id, MAX_INTENTOS, MINUTOS_BLOQUEO);
      await Evento.registrar(c, { tipo: bloqueo ? 'bloqueo' : 'login_fallido', usuarioId: u.id, usuarioIntentado: usuario, ...origen });
      return { error: bloqueo ? bloqueado() : new ErrorApp(401, MENSAJE_FALLO, 'credenciales') };
    }

    await Usuario.registrarIngreso(c, u.id);
    const perfil = await Usuario.obtenerPerfil(c, u.id);
    if (!perfil) return { error: new ErrorApp(401, MENSAJE_FALLO, 'credenciales') };

    const horas = Number(perfil.roles.includes('gerencia')
      ? await obtenerParametro(c, 'sesion.horas_gerencia', 720)
      : await obtenerParametro(c, 'sesion.horas', 12));
    const { token, huella } = nuevoToken();
    await Sesion.crear(c, { usuarioId: u.id, huella, horas, ...origen });
    await Evento.registrar(c, { tipo: 'login_ok', usuarioId: u.id, ...origen });
    return { token, horas, perfil };
  });

  if ('error' in resultado) throw resultado.error;
  return resultado;
}

const bloqueado = () => new ErrorApp(
  423, `Cuenta bloqueada por intentos fallidos. Intente en ${MINUTOS_BLOQUEO} minutos o pida ayuda a TI.`, 'bloqueado');

/** Valida el token de la cookie y devuelve el perfil con roles y permisos vigentes. */
export async function validarSesion(token: string) {
  const db = bd();
  const huella = huellaToken(token);
  const sesion = await Sesion.buscarVigente(db, huella);
  if (!sesion) return null;
  const perfil = await Usuario.obtenerPerfil(db, sesion.usuario_id);
  return perfil ? { ...perfil, huella } : null;
}

export async function cerrarSesion(token: string, usuarioId: number, origen: Origen) {
  await conContexto({ usuarioId, ip: origen.ip }, async c => {
    await Sesion.revocar(c, huellaToken(token));
    await Evento.registrar(c, { tipo: 'logout', usuarioId, ...origen });
  });
}

export async function cambiarContrasena(usuarioId: number, actual: string, nueva: string, huellaActual: string, origen: Origen) {
  // Verificación y cálculo de hash fuera de la transacción para no bloquear el pool de BD
  const previo = await Usuario.buscarPorId(bd(), usuarioId);
  if (!previo) throw noAutorizado();
  if (!(await verificarContrasena(actual, previo.hash_contrasena))) throw invalido('La contraseña actual no es correcta.');
  if (actual === nueva) throw invalido('La contraseña nueva debe ser distinta de la actual.');
  const problema = problemaContrasena(nueva, previo.usuario);
  if (problema) throw invalido(problema);
  const nuevoHash = await hashContrasena(nueva);

  await conContexto({ usuarioId, ip: origen.ip, motivo: 'cambio de contraseña' }, async c => {
    const u = await Usuario.buscarPorId(c, usuarioId, true);
    if (!u) throw noAutorizado();
    if (u.hash_contrasena !== previo.hash_contrasena) throw invalido('La contraseña actual cambió recientemente. Intente de nuevo.');
    await Usuario.cambiarContrasena(c, usuarioId, nuevoHash, false);
    await Sesion.revocarOtras(c, usuarioId, huellaActual);
    await Evento.registrar(c, { tipo: 'cambio_contrasena', usuarioId, ...origen });
  });
}
