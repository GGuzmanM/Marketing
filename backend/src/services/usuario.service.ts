import { bd, conContexto, type Consulta, type Contexto } from '../config/db.js';
import * as Usuario from '../models/usuario.model.js';
import * as Persona from '../models/persona.model.js';
import * as Rol from '../models/rol.model.js';
import * as Delegacion from '../models/delegacion.model.js';
import * as Sesion from '../models/sesion.model.js';
import * as Evento from '../models/eventoSeguridad.model.js';
import { ErrorApp, invalido, noEncontrado } from '../utils/errores.js';
import { contrasenaTemporal, hashContrasena } from '../utils/seguridad.js';
import { hoyLima } from '../utils/validacion.js';

export interface DatosUsuarioNuevo {
  usuario: string;
  nombres: string;
  apellidos?: string;
  correo?: string | null;
  areaCodigo?: string | null;
  roles: string[];
  motivo?: string;
}

/**
 * Crea una persona con su cuenta y roles (lo usa el script del primer administrador).
 * La contraseña es temporal: se entrega por separado y se cambia al primer ingreso.
 */
export async function crearUsuario(datos: DatosUsuarioNuevo, ctx: Contexto = {}) {
  const temporal = contrasenaTemporal();
  const hash = await hashContrasena(temporal);
  const id = await conContexto(ctx, c =>
    Usuario.crear(c, { ...datos, apellidos: datos.apellidos ?? '', hash }),
  );
  return { id, contrasenaTemporal: temporal };
}

// ---------------------------------------------------------------------
// Administración (permiso usuario.gestionar)
// ---------------------------------------------------------------------
export interface Admin { id: number; personaId: number; ip: string | null; agente: string | null }

const ROL_ADMIN = 'admin_ti';
const LOCK_ADMIN = 741852963;
const ctx = (a: Admin, motivo?: string | null): Contexto => ({ usuarioId: a.id, ip: a.ip, motivo: motivo ?? null });

export function listarPersonas(f: { texto?: string; incluirInactivos?: boolean }) {
  return Persona.listar(bd(), f);
}

export async function opciones() {
  const db = bd();
  return { roles: await Rol.listarRoles(db) };
}

async function exigirPersona(c: Consulta, id: number) {
  const p = await Persona.buscar(c, id);
  if (!p) throw noEncontrado('No existe esa persona.');
  return p;
}

export async function detallePersona(id: number) {
  const db = bd();
  const p = await exigirPersona(db, id);
  return {
    persona: p,
    roles: p.usuario_id ? await Rol.asignaciones(db, p.usuario_id) : [],
    delegaciones: await Delegacion.listar(db, false, id),
  };
}

export interface DatosCuenta { usuario: string; roles: string[] }

async function crearCuentaEn(c: Consulta, a: Admin, personaId: number, cuenta: DatosCuenta, temporal: string, hash: string) {
  const roles = [...new Set(cuenta.roles)];
  if (!roles.length) throw invalido('Asigne al menos un rol a la cuenta.');
  const existe = await Usuario.buscarPorUsuario(c, cuenta.usuario);
  if (existe) throw new ErrorApp(409, 'Ese nombre de usuario ya está en uso.', 'duplicado');
  const usuarioId = await Usuario.crearCuenta(c, personaId, cuenta.usuario, hash);
  for (const rol of roles) {
    if (!(await Rol.asignar(c, usuarioId, rol, null, null, 'Cuenta nueva'))) throw invalido(`El rol "${rol}" no existe.`);
    await Evento.registrar(c, { tipo: 'rol_asignado', usuarioId, ip: a.ip, agente: a.agente, detalle: { rol, por: a.id } });
  }
  return { usuarioId, contrasenaTemporal: temporal };
}

/** Registra a una persona (con o sin cuenta de acceso). La contraseña temporal se muestra una sola vez. */
export async function crearPersona(a: Admin, datos: Persona.DatosPersona, cuenta: DatosCuenta | null) {
  // bcrypt fuera de la transacción para no retener conexiones del pool
  const temporal = cuenta ? contrasenaTemporal() : '';
  const hash = cuenta ? await hashContrasena(temporal) : '';
  return conContexto(ctx(a, 'Alta de persona'), async c => {
    const personaId = await Persona.crear(c, datos);
    const acceso = cuenta ? await crearCuentaEn(c, a, personaId, cuenta, temporal, hash) : null;
    return { personaId, ...acceso };
  });
}

export async function crearCuenta(a: Admin, personaId: number, cuenta: DatosCuenta) {
  const temporal = contrasenaTemporal();
  const hash = await hashContrasena(temporal);
  return conContexto(ctx(a, 'Alta de cuenta'), async c => {
    const p = await exigirPersona(c, personaId);
    if (p.usuario_id) throw new ErrorApp(409, 'Esta persona ya tiene una cuenta.', 'duplicado');
    if (!p.activo) throw invalido('La persona está inactiva.');
    return crearCuentaEn(c, a, personaId, cuenta, temporal, hash);
  });
}

export function actualizarPersona(a: Admin, personaId: number, datos: Persona.DatosPersona & { activo: boolean }) {
  return conContexto(ctx(a), async c => {
    const p = await exigirPersona(c, personaId);
    if (!datos.activo && p.activo) {
      if (personaId === a.personaId) throw invalido('No puede desactivarse a sí mismo.');
      if (p.usuario_id) await protegerUltimoAdmin(c, null, p.usuario_id);
    }
    await Persona.actualizar(c, personaId, datos);
    if (!datos.activo && p.usuario_id) {
      if (p.cuenta_activa) await Usuario.cambiarActivo(c, p.usuario_id, false);
      await Sesion.revocarOtras(c, p.usuario_id, null);
    }
  });
}

async function exigirCuenta(c: Consulta, personaId: number) {
  const p = await exigirPersona(c, personaId);
  if (!p.usuario_id) throw invalido('Esta persona no tiene cuenta de acceso.');
  return { ...p, usuario_id: p.usuario_id };
}

/** Evita dejar el sistema sin ningún Administrador TI activo (serializado con bloqueo transaccional). */
async function protegerUltimoAdmin(c: Consulta, asignacionId: number | null, usuarioId: number | null) {
  await c.query('select pg_advisory_xact_lock($1)', [LOCK_ADMIN]);
  if (await Rol.contarVigentes(c, ROL_ADMIN, asignacionId, usuarioId) === 0) {
    throw new ErrorApp(409, 'Debe quedar al menos un Administrador TI activo.', 'ultimo_admin');
  }
}

export function cambiarEstadoCuenta(a: Admin, personaId: number, activo: boolean, motivo: string | null) {
  return conContexto(ctx(a, motivo), async c => {
    const p = await exigirCuenta(c, personaId);
    if (activo && !p.activo) throw invalido('No se puede activar la cuenta de una persona inactiva. Active primero su ficha.');
    if (!activo) {
      if (p.usuario_id === a.id) throw invalido('No puede desactivar su propia cuenta.');
      await protegerUltimoAdmin(c, null, p.usuario_id);
    }
    await Usuario.cambiarActivo(c, p.usuario_id, activo);
    if (!activo) await Sesion.revocarOtras(c, p.usuario_id, null);
  });
}

export function asignarRol(
  a: Admin, personaId: number, d: { rol: string; desde: string | null; hasta: string | null; motivo: string | null },
) {
  if (d.hasta && d.hasta < (d.desde ?? hoyLima())) throw invalido('La fecha final no puede ser anterior a la inicial.');
  return conContexto(ctx(a, d.motivo), async c => {
    const p = await exigirCuenta(c, personaId);
    await c.query('select 1 from seg.usuario where id = $1 for update', [p.usuario_id]);
    if (await Rol.tieneSolapamiento(c, p.usuario_id, d.rol, d.desde, d.hasta)) {
      throw new ErrorApp(409, 'Esta persona ya tiene ese rol asignado en esas fechas.', 'duplicado');
    }
    const id = await Rol.asignar(c, p.usuario_id, d.rol, d.desde, d.hasta, d.motivo);
    if (!id) throw invalido('Ese rol no existe.');
    await Evento.registrar(c, {
      tipo: 'rol_asignado', usuarioId: p.usuario_id, ip: a.ip, agente: a.agente,
      detalle: { rol: d.rol, desde: d.desde, hasta: d.hasta, por: a.id },
    });
    return { id };
  });
}

export function retirarRol(a: Admin, personaId: number, asignacionId: number, motivo: string | null) {
  return conContexto(ctx(a, motivo), async c => {
    const p = await exigirCuenta(c, personaId);
    const asig = await Rol.buscarAsignacion(c, asignacionId);
    if (!asig || asig.usuario_id !== p.usuario_id) throw noEncontrado('No existe esa asignación.');
    if (asig.rol === ROL_ADMIN) await protegerUltimoAdmin(c, asignacionId, null);
    const retirada = await Rol.retirar(c, asignacionId, motivo);
    if (!retirada) throw new ErrorApp(409, 'Esa asignación de rol ya había vencido.', 'estado');
    await Evento.registrar(c, {
      tipo: 'rol_retirado', usuarioId: p.usuario_id, ip: a.ip, agente: a.agente,
      detalle: { rol: asig.rol, motivo, por: a.id },
    });
  });
}

/** Nueva contraseña temporal: se muestra una sola vez y se cierran las sesiones abiertas. */
export async function reiniciarContrasena(a: Admin, personaId: number) {
  const temporal = contrasenaTemporal();
  const hash = await hashContrasena(temporal);
  return conContexto(ctx(a, 'Reinicio de contraseña'), async c => {
    const p = await exigirCuenta(c, personaId);
    if (p.usuario_id === a.id) throw invalido('Use "Cambiar contraseña" para cambiar su propia contraseña.');
    await Usuario.cambiarContrasena(c, p.usuario_id, hash, true);
    await Usuario.desbloquear(c, p.usuario_id);
    await Sesion.revocarOtras(c, p.usuario_id, null);
    await Evento.registrar(c, { tipo: 'reseteo_contrasena', usuarioId: p.usuario_id, ip: a.ip, agente: a.agente, detalle: { por: a.id } });
    return { contrasenaTemporal: temporal };
  });
}

export function desbloquear(a: Admin, personaId: number) {
  return conContexto(ctx(a, 'Desbloqueo'), async c => {
    const p = await exigirCuenta(c, personaId);
    await Usuario.desbloquear(c, p.usuario_id);
    await Evento.registrar(c, { tipo: 'desbloqueo', usuarioId: p.usuario_id, ip: a.ip, agente: a.agente, detalle: { por: a.id } });
  });
}

// ---------------------------------------------------------------------
// Delegaciones
// ---------------------------------------------------------------------
export function listarDelegaciones(soloActivas: boolean, personaId?: number) {
  return Delegacion.listar(bd(), soloActivas, personaId);
}

export function buscarDelegacion(id: number) {
  return Delegacion.buscarPorId(bd(), id);
}

export function crearDelegacion(
  a: Admin,
  d: { titularId: number; delegadoId: number; alcance: 'todo' | 'tickets' | 'piezas'; desde: string | null; hasta: string | null; motivo: string | null },
) {
  if (d.titularId === d.delegadoId) throw invalido('Quien delega y quien recibe deben ser personas distintas.');
  if (d.hasta && d.hasta < (d.desde ?? hoyLima())) throw invalido('La fecha final no puede ser anterior a la inicial.');
  return conContexto(ctx(a, d.motivo), async c => {
    const [t, g] = [await exigirPersona(c, d.titularId), await exigirPersona(c, d.delegadoId)];
    if (!t.activo || !g.activo) throw invalido('Ambas personas deben estar activas.');
    if (!g.usuario_id || !g.cuenta_activa) throw invalido('Quien recibe la delegación necesita una cuenta activa.');
    return { id: await Delegacion.crear(c, d) };
  });
}

export function anularDelegacion(a: Admin, id: number, motivo: string | null) {
  return conContexto(ctx(a, motivo), async c => {
    if (!(await Delegacion.anular(c, id))) throw noEncontrado('No existe una delegación activa con ese número.');
  });
}
