import * as Archivo from '../models/archivo.model.js';
import { bd, conContexto, type Consulta } from '../config/db.js';
import * as Ticket from '../models/ticket.model.js';
import * as Catalogo from '../models/catalogo.model.js';
import * as Evento from '../models/eventoSeguridad.model.js';
import { resumenDeSolicitud } from '../models/trabajo.model.js';
import { obtenerParametro } from '../models/parametro.model.js';
import { ErrorApp, invalido, noEncontrado, prohibido } from '../utils/errores.js';
import { huellaToken, nuevoToken } from '../utils/seguridad.js';
import { hoyLima } from '../utils/validacion.js';

type Estado = Ticket.EstadoTicket;

/** Nombre visible de cada estado (el mismo para el equipo y para el solicitante). */
export const ESTADOS: Record<Estado, string> = {
  nuevo: 'Recibida',
  por_aprobar: 'Por aprobar',
  requiere_info: 'Falta información',
  aprobado: 'Aprobada',
  en_produccion: 'En producción',
  por_validar: 'Por validar',
  cerrado: 'Cerrada',
  rechazado: 'Rechazada',
  duplicado: 'Duplicada',
  cancelado: 'Cancelada',
};

export const FINALES: Estado[] = ['cerrado', 'rechazado', 'duplicado', 'cancelado'];
const ABIERTOS = (Object.keys(ESTADOS) as Estado[]).filter(e => !FINALES.includes(e));

export const CANALES = {
  whatsapp: 'WhatsApp', llamada: 'llamada', correo: 'correo', presencial: 'en persona', reunion: 'reunión',
} as const;
export type Canal = keyof typeof CANALES;

export interface UsuarioActual {
  id: number;
  personaId: number;
  permisos: string[];
  ip: string | null;
}

// ---------------------------------------------------------------------
// Creación
// ---------------------------------------------------------------------
export interface DatosSolicitud {
  solicitanteNombre: string;
  solicitantePersonaId?: number | null;
  areaId: number;
  sedeId?: number | null;
  contacto?: string | null;
  titulo: string;
  descripcion: string;
  tipoPiezaId?: number | null;
  prioridad: 'baja' | 'normal' | 'alta' | 'urgente';
  motivoUrgencia?: string | null;
  fechaDeseada?: string | null;
}

async function validarSolicitud(c: Consulta, s: DatosSolicitud, origen: 'formulario' | 'verbal' | 'interno_marketing') {
  const area = await c.query<{ codigo: string; es_marketing: boolean }>(
    'select codigo, es_marketing from cat.area where id = $1 and activo', [s.areaId]);
  if (!area.rows.length) throw invalido('Elija el área que hace la solicitud.');
  const { codigo, es_marketing } = area.rows[0];
  if (origen === 'formulario' && es_marketing) throw invalido('Elija el área que hace la solicitud.');
  if (origen === 'interno_marketing' && !['MKT_DIS', 'MKT_AV'].includes(codigo)) {
    throw invalido('Un pedido interno debe venir de Diseño gráfico o de Producción audiovisual.');
  }
  if (codigo === 'REC' && !s.sedeId) throw invalido('Recepción debe indicar la sede.');
  if (s.sedeId && !(await Catalogo.sedeActiva(c, s.sedeId))) throw invalido('La sede indicada no existe o está inactiva.');
  if (s.tipoPiezaId && !(await Catalogo.grupoTipoPieza(c, s.tipoPiezaId))) throw invalido('El tipo de pieza elegido no existe o está inactivo.');
  if (s.solicitantePersonaId && !(await Catalogo.personaActiva(c, s.solicitantePersonaId))) throw invalido('La persona solicitante no existe o está inactiva.');
  if (s.prioridad === 'urgente' && !s.motivoUrgencia?.trim()) throw invalido('Indique por qué es urgente.');
  if (s.fechaDeseada && s.fechaDeseada < hoyLima()) throw invalido('La fecha deseada no puede ser anterior a hoy.');
  return codigo;
}

async function estadoInicial(c: Consulta): Promise<Estado> {
  return (await obtenerParametro(c, 'ticket.requiere_aprobacion', true)) ? 'por_aprobar' : 'nuevo';
}

function base(s: DatosSolicitud) {
  return {
    solicitanteNombre: s.solicitanteNombre.trim(),
    solicitantePersonaId: s.solicitantePersonaId ?? null,
    solicitanteAreaId: s.areaId,
    solicitanteSedeId: s.sedeId ?? null,
    solicitanteContacto: s.contacto?.trim() || null,
    titulo: s.titulo.trim(),
    descripcion: s.descripcion.trim(),
    tipoPiezaId: s.tipoPiezaId ?? null,
    prioridad: s.prioridad,
    motivoUrgencia: s.prioridad === 'urgente' ? s.motivoUrgencia!.trim() : null,
    fechaDeseada: s.fechaDeseada || null,
  };
}

/** Solicitud enviada desde el formulario de la red interna (sin iniciar sesión). */
export async function crearDesdeFormulario(s: DatosSolicitud, ip: string | null) {
  const { token: clave, huella } = nuevoToken();
  const t = await conContexto({ ip }, async c => {
    await validarSolicitud(c, s, 'formulario');
    return Ticket.crear(c, {
      ...base(s), origen: 'formulario', estado: await estadoInicial(c),
      solicitantePersonaId: null, areaDestinoId: null, confidencial: false, ipOrigen: ip, claveHash: huella,
    });
  });
  return { codigo: t.codigo, clave };
}

/** Pedido verbal (por ejemplo, de Gerencia) o interno entre Diseño y Audiovisual, registrado por Marketing. */
export async function registrarInterno(
  u: UsuarioActual,
  s: DatosSolicitud & { origen: 'verbal' | 'interno_marketing'; areaDestinoId?: number | null; confidencial?: boolean },
) {
  const { token: clave, huella } = nuevoToken();
  const motivo = s.origen === 'verbal' ? 'Pedido verbal registrado por Marketing' : 'Pedido interno de Marketing';
  const t = await conContexto({ usuarioId: u.id, ip: u.ip, motivo }, async c => {
    await validarSolicitud(c, s, s.origen);
    if (s.areaDestinoId) await validarAreaDestino(c, s.areaDestinoId);
    return Ticket.crear(c, {
      ...base(s), origen: s.origen, estado: await estadoInicial(c),
      areaDestinoId: s.areaDestinoId ?? null, confidencial: !!s.confidencial, ipOrigen: u.ip, claveHash: huella,
    });
  });
  return { codigo: t.codigo, clave };
}

async function validarAreaDestino(c: Consulta, areaId: number) {
  const r = await c.query('select 1 from cat.area where id = $1 and es_marketing and activo', [areaId]);
  if (!r.rows.length) throw invalido('El área que atiende debe ser Marketing o una de sus subáreas.');
}

/** Una solicitud no se entrega ni se cancela mientras tenga trabajos sin terminar: quedarían sueltos. */
async function sinTrabajosAbiertos(c: Consulta, ticketId: number, para: string) {
  const { abiertos } = await resumenDeSolicitud(c, ticketId);
  if (abiertos > 0) {
    throw new ErrorApp(409, `Esta solicitud tiene ${abiertos === 1 ? 'un trabajo' : `${abiertos} trabajos`} sin terminar. Termínelo${abiertos === 1 ? '' : 's'} o descártelo${abiertos === 1 ? '' : 's'} antes de ${para}.`, 'trabajos_abiertos');
  }
}

async function validarPersona(c: Consulta, personaId: number) {
  const r = await c.query(
    `select 1 from seg.persona p join cat.area a on a.id = p.area_id
      where p.id = $1 and p.activo and a.es_marketing and a.activo`, [personaId]);
  if (!r.rows.length) throw invalido('El responsable debe ser una persona activa de Marketing.');
}

// ---------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------

/** Lo que ve el solicitante con su código: sin datos de otras personas. */
export async function consultarPublico(codigo: string) {
  const db = bd();
  const t = await Ticket.consultaPublica(db, codigo);
  if (!t) throw noEncontrado('No existe una solicitud con ese código.');
  return {
    codigo: t.codigo,
    titulo: t.confidencial ? null : t.titulo,
    estado: t.estado,
    estadoNombre: ESTADOS[t.estado],
    atiende: t.area_destino,
    mensaje: !t.confidencial && t.estado === 'requiere_info' ? await Ticket.ultimoMotivo(db, t.id, 'requiere_info') : null,
    // Por qué no se atenderá: el solicitante tiene que poder leerlo (sin exponer confidenciales ni nombre de quien decidió)
    motivoCierre: !t.confidencial && (t.estado === 'rechazado' || t.estado === 'cancelado')
      ? (await Ticket.ultimoMotivo(db, t.id, t.estado))?.replace(/\s*\(por delegación de [^)]*\)$/, '') || null
      : null,
    resultado: t.resultado_cierre,
    puedeValidar: t.estado === 'por_validar' && !!t.clave_validacion_hash,
    // Con su enlace personal, el solicitante contesta aquí mismo lo que Marketing le preguntó
    puedeResponder: t.estado === 'requiere_info' && !!t.clave_validacion_hash,
    recibidaEn: t.creado_en,
    actualizadaEn: t.actualizado_en,
  };
}

export async function listar(u: UsuarioActual, filtros: { estados?: string[]; texto?: string; mias?: boolean }) {
  return Ticket.listar(bd(), {
    ...filtros,
    asignadoA: filtros.mias ? u.personaId : undefined,
    verConfidenciales: u.permisos.includes('confidencial.ver'),
    personaId: u.personaId,
    limite: 300,
  });
}

export function puedeVer(u: Pick<UsuarioActual, 'personaId' | 'permisos'>, t: Ticket.TicketDetalle) {
  return !t.confidencial || u.permisos.includes('confidencial.ver') || t.asignado_persona_id === u.personaId;
}

export async function detalle(u: UsuarioActual, codigo: string) {
  const db = bd();
  const t = await Ticket.buscarPorCodigo(db, codigo);
  if (!t || !puedeVer(u, t)) throw noEncontrado('No existe una solicitud con ese código.');
  const delegacion = await Ticket.delegacionVigente(db, u.personaId);
  return {
    ...t,
    estadoNombre: ESTADOS[t.estado],
    historial: await Ticket.historial(db, t.id),
    // Lo que adjuntó quien pidió (sin cuenta) se muestra como del solicitante
    archivos: (await Archivo.deTicket(db, t.id)).map(a => (a.subido_por_usuario_id === null ? { ...a, subido_por: 'Solicitante' } : a)),
    puedeAdjuntar: u.permisos.includes('archivo.subir') && !FINALES.includes(t.estado),
    acciones: accionesDisponibles(u, t, !!delegacion),
  };
}

// ---------------------------------------------------------------------
// Acciones (máquina de estados)
// ---------------------------------------------------------------------
export type Accion =
  | 'aprobar' | 'rechazar' | 'pedir_info' | 'retomar' | 'duplicado' | 'asignar'
  | 'iniciar' | 'entregar' | 'validar' | 'cerrar_sin_respuesta' | 'cancelar';

interface Regla {
  desde: Estado[];
  /** Quién puede: permisos, 'aprobador' (permiso o delegación) o 'responsable' (la persona asignada). */
  quien: (string | 'aprobador' | 'responsable')[];
}

const REGLAS: Record<Accion, Regla> = {
  aprobar: { desde: ['nuevo', 'por_aprobar', 'requiere_info'], quien: ['aprobador'] },
  rechazar: { desde: ['nuevo', 'por_aprobar', 'requiere_info'], quien: ['aprobador'] },
  pedir_info: { desde: ['nuevo', 'por_aprobar'], quien: ['aprobador', 'ticket.asignar'] },
  retomar: { desde: ['requiere_info'], quien: ['aprobador', 'ticket.asignar', 'ticket.registrar'] },
  duplicado: { desde: ['nuevo', 'por_aprobar', 'requiere_info'], quien: ['aprobador', 'ticket.asignar'] },
  asignar: { desde: ABIERTOS, quien: ['ticket.asignar'] },
  iniciar: { desde: ['aprobado'], quien: ['ticket.asignar', 'responsable'] },
  entregar: { desde: ['en_produccion'], quien: ['ticket.asignar', 'responsable'] },
  validar: { desde: ['por_validar'], quien: ['ticket.cerrar'] },
  cerrar_sin_respuesta: { desde: ['por_validar'], quien: ['ticket.cerrar'] },
  cancelar: { desde: ABIERTOS, quien: ['aprobador', 'ticket.cerrar'] },
};

function puedeRol(u: UsuarioActual, t: Ticket.TicketDetalle, accion: Accion, porDelegacion: boolean) {
  return REGLAS[accion].quien.some(q =>
    q === 'aprobador' ? u.permisos.includes('ticket.aprobar') || porDelegacion
      : q === 'responsable' ? t.asignado_persona_id === u.personaId
        : u.permisos.includes(q));
}

function permitido(u: UsuarioActual, t: Ticket.TicketDetalle, accion: Accion, porDelegacion: boolean) {
  return REGLAS[accion].desde.includes(t.estado) && puedeRol(u, t, accion, porDelegacion);
}

function accionesDisponibles(u: UsuarioActual, t: Ticket.TicketDetalle, porDelegacion: boolean) {
  return (Object.keys(REGLAS) as Accion[]).filter(a => permitido(u, t, a, porDelegacion));
}

export interface DatosAccion {
  areaDestinoId?: number | null;
  asignadoPersonaId?: number | null;
  prioridad?: 'baja' | 'normal' | 'alta' | 'urgente';
  motivoUrgencia?: string | null;
  plazoAcordado?: string | null;
  confidencial?: boolean;
  motivo?: string | null;
  codigoOriginal?: string;
  resultado?: 'conforme' | 'con_observaciones' | 'no_conforme';
  canal?: Canal;
}

const texto = (v?: string | null) => v?.trim() || null;
const exigir = (v: string | null | undefined, mensaje: string) => {
  const t = texto(v);
  if (!t || t.length < 3) throw invalido(mensaje);
  return t;
};

export async function ejecutarAccion(u: UsuarioActual, codigo: string, accion: Accion, d: DatosAccion) {
  return bd().transaccion(async c => {
    const t = await Ticket.buscarPorCodigo(c, codigo, true);
    if (!t || !puedeVer(u, t)) throw noEncontrado('No existe una solicitud con ese código.');
    const delegacion = await Ticket.delegacionVigente(c, u.personaId);
    const porDelegacion = !u.permisos.includes('ticket.aprobar') && !!delegacion;
    // Verifica autorización de rol antes de revelar el estado actual de la solicitud
    if (!puedeRol(u, t, accion, !!delegacion)) throw prohibido();
    if (!REGLAS[accion].desde.includes(t.estado)) {
      throw new ErrorApp(409, `No se puede hacer esto con una solicitud en estado "${ESTADOS[t.estado]}".`, 'estado');
    }

    const { cambios, motivo } = await calcularCambios(c, u, t, accion, d);
    const nota = porDelegacion && ['aprobar', 'rechazar', 'cancelar'].includes(accion)
      ? [motivo, `(por delegación de ${delegacion!.titular})`].filter(Boolean).join(' ')
      : motivo;

    // Quién y por qué: lo leen los triggers de auditoría e historial
    await c.query(
      `select set_config('app.usuario_id', $1, true), set_config('app.ip', $2, true), set_config('app.motivo', $3, true)`,
      [String(u.id), u.ip ?? '', nota ?? ''],
    );
    await Ticket.actualizar(c, t.id, cambios);
    if (cambios.confidencial === true && !t.confidencial) {
      // Lo que nace de una solicitud confidencial también lo es: trabajos y sus actividades
      await c.query('update flujo.trabajo set confidencial = true where ticket_id = $1 and not confidencial', [t.id]);
      await c.query(
        `update ops.actividad set confidencial = true
          where not confidencial and trabajo_id in (select id from flujo.trabajo where ticket_id = $1)`, [t.id]);
    }
    if (accion === 'aprobar' || accion === 'rechazar') {
      await Ticket.registrarDecision(c, {
        ticketId: t.id, decision: accion === 'aprobar' ? 'aprobado' : 'rechazado',
        aprobadorPersonaId: u.personaId, comentario: motivo, delegacionId: porDelegacion ? delegacion!.id : null,
      });
    }
    return { codigo: t.codigo, estado: cambios.estado ?? t.estado };
  });
}

async function calcularCambios(c: Consulta, u: UsuarioActual, t: Ticket.TicketDetalle, accion: Accion, d: DatosAccion):
  Promise<{ cambios: Ticket.CambiosTicket; motivo: string | null }> {
  switch (accion) {
    case 'aprobar': {
      const areaDestinoId = d.areaDestinoId ?? t.area_destino_id;
      if (!areaDestinoId) throw invalido('Indique qué área atenderá la solicitud.');
      await validarAreaDestino(c, areaDestinoId);
      if (d.asignadoPersonaId) await validarPersona(c, d.asignadoPersonaId);
      return {
        cambios: { estado: 'aprobado', area_destino_id: areaDestinoId, asignado_persona_id: d.asignadoPersonaId ?? t.asignado_persona_id },
        motivo: texto(d.motivo),
      };
    }
    case 'rechazar':
      return { cambios: { estado: 'rechazado', cerrado_en: 'now' }, motivo: exigir(d.motivo, 'Indique el motivo del rechazo.') };
    case 'pedir_info':
      return { cambios: { estado: 'requiere_info' }, motivo: exigir(d.motivo, 'Escriba qué información falta.') };
    case 'retomar': {
      const estado = await estadoInicial(c);
      return { cambios: { estado }, motivo: texto(d.motivo) ?? 'Se recibió la información' };
    }
    case 'duplicado': {
      const original = d.codigoOriginal ? await Ticket.buscarPorCodigo(c, d.codigoOriginal, true) : null;
      if (!original || !puedeVer(u, original)) throw invalido('Indique el código de la solicitud original.');
      if (original.id === t.id) throw invalido('Una solicitud no puede ser duplicado de sí misma.');
      if (original.estado === 'duplicado') throw invalido(`${original.codigo} también está marcada como duplicada. Indique la solicitud original.`);
      return {
        cambios: { estado: 'duplicado', duplicado_de_id: original.id, cerrado_en: 'now' },
        motivo: `Duplicado de ${original.codigo}`,
      };
    }
    case 'asignar': {
      if (d.areaDestinoId === null && ['aprobado', 'en_produccion', 'por_validar'].includes(t.estado)) {
        throw invalido('No se puede quitar el área destino en una solicitud ya aprobada.');
      }
      if (d.asignadoPersonaId === null && ['en_produccion', 'por_validar'].includes(t.estado)) {
        throw invalido('No se puede quitar el responsable mientras la solicitud está en producción o por validar.');
      }
      if (d.confidencial === false && t.confidencial && !u.permisos.includes('confidencial.ver')) {
        throw prohibido('Solo quien coordina con acceso a confidenciales puede quitar la marca de confidencial.');
      }
      if (d.areaDestinoId) await validarAreaDestino(c, d.areaDestinoId);
      if (d.asignadoPersonaId) await validarPersona(c, d.asignadoPersonaId);
      const prioridad = d.prioridad ?? (t.prioridad as DatosAccion['prioridad']);
      const motivoUrgencia = prioridad === 'urgente' ? texto(d.motivoUrgencia) ?? t.motivo_urgencia : null;
      if (prioridad === 'urgente' && !motivoUrgencia) throw invalido('Indique por qué es urgente.');
      return {
        cambios: {
          area_destino_id: d.areaDestinoId === undefined ? undefined : d.areaDestinoId,
          asignado_persona_id: d.asignadoPersonaId === undefined ? undefined : d.asignadoPersonaId,
          prioridad, motivo_urgencia: motivoUrgencia,
          plazo_acordado: d.plazoAcordado === undefined ? undefined : d.plazoAcordado,
          confidencial: d.confidencial,
        },
        motivo: null,
      };
    }
    case 'iniciar':
      if (!t.asignado_persona_id) throw invalido('Asigne un responsable antes de iniciar la producción.');
      return { cambios: { estado: 'en_produccion' }, motivo: texto(d.motivo) };
    case 'entregar':
      await sinTrabajosAbiertos(c, t.id, 'entregarla');
      return { cambios: { estado: 'por_validar' }, motivo: texto(d.motivo) ?? 'Entregado al solicitante para su validación' };
    case 'validar': {
      if (!d.resultado) throw invalido('Indique el resultado de la validación.');
      if (!d.canal) throw invalido('Indique por qué medio dio su respuesta el solicitante.');
      const comentario = d.resultado === 'conforme' ? texto(d.motivo) : exigir(d.motivo, 'Escriba las observaciones del solicitante.');
      // "por WhatsApp", "por llamada", pero "en persona" y "en una reunión"
      const medio = d.canal === 'presencial' ? 'en persona' : d.canal === 'reunion' ? 'en una reunión' : `por ${CANALES[d.canal]}`;
      const motivo = [`Respuesta del solicitante ${medio}`, comentario].filter(Boolean).join(': ');
      return d.resultado === 'no_conforme'
        ? { cambios: { estado: 'en_produccion' }, motivo: `No conforme. ${motivo}` }
        : { cambios: { estado: 'cerrado', resultado_cierre: d.resultado, cerrado_en: 'now' }, motivo };
    }
    case 'cerrar_sin_respuesta':
      return {
        cambios: { estado: 'cerrado', resultado_cierre: 'sin_respuesta', cerrado_en: 'now' },
        motivo: texto(d.motivo) ?? 'Cerrada sin respuesta del solicitante',
      };
    case 'cancelar':
      await sinTrabajosAbiertos(c, t.id, 'cancelarla');
      return { cambios: { estado: 'cancelado', cerrado_en: 'now' }, motivo: exigir(d.motivo, 'Indique el motivo de la cancelación.') };
  }
}

/** El solicitante da su conformidad desde el enlace que recibió (código + clave). */
export async function validarPublico(
  codigo: string, clave: string, resultado: 'conforme' | 'con_observaciones' | 'no_conforme', comentario: string | null, ip: string | null,
) {
  return bd().transaccion(async c => {
    const t = await Ticket.consultaPublica(c, codigo, true);
    if (!t || !t.clave_validacion_hash || t.clave_validacion_hash !== huellaToken(clave)) {
      void Evento.registrar(bd(), { tipo: 'acceso_denegado', ip, detalle: { motivo: 'clave_invalida', accion: 'validar', codigo } }).catch(() => {});
      throw new ErrorApp(403, 'El enlace de validación no es correcto. Pida a Marketing que registre su respuesta.', 'clave');
    }
    if (t.estado !== 'por_validar') throw new ErrorApp(409, 'Esta solicitud no está esperando su validación.', 'estado');
    const obs = texto(comentario);
    if (resultado !== 'conforme' && (!obs || obs.length < 3)) throw invalido('Cuéntenos qué hay que corregir o mejorar.');
    const motivo = ['Respuesta del solicitante desde su enlace', obs].filter(Boolean).join(': ');
    await c.query(
      `select set_config('app.usuario_id', '', true), set_config('app.ip', $1, true), set_config('app.motivo', $2, true)`,
      [ip ?? '', resultado === 'no_conforme' ? `No conforme. ${motivo}` : motivo],
    );
    await Ticket.actualizar(c, t.id, resultado === 'no_conforme'
      ? { estado: 'en_produccion' }
      : { estado: 'cerrado', resultado_cierre: resultado, cerrado_en: 'now' });
    return { estado: resultado === 'no_conforme' ? 'en_produccion' : 'cerrado' };
  });
}

/**
 * El solicitante contesta, desde su enlace, la información que Marketing le pidió: un texto,
 * una imagen adjunta o ambos. La solicitud vuelve a la bandeja de Marketing con la respuesta en el historial.
 */
export async function responderPublico(codigo: string, clave: string, respuesta: string | null, ip: string | null) {
  return bd().transaccion(async c => {
    const t = await Ticket.consultaPublica(c, codigo, true);
    if (!t || !t.clave_validacion_hash || t.clave_validacion_hash !== huellaToken(clave)) {
      void Evento.registrar(bd(), { tipo: 'acceso_denegado', ip, detalle: { motivo: 'clave_invalida', accion: 'responder', codigo } }).catch(() => {});
      throw new ErrorApp(403, 'El enlace personal no es correcto. Responda a Marketing por el medio habitual.', 'clave');
    }
    if (t.estado !== 'requiere_info') throw new ErrorApp(409, 'Esta solicitud no está esperando información.', 'estado');
    const dicho = texto(respuesta);
    const adjuntos = await Archivo.contarDeSolicitante(c, t.id, await Ticket.ultimoCambioA(c, t.id, 'requiere_info'));
    if (!adjuntos && (!dicho || dicho.length < 3)) throw invalido('Escriba su respuesta o adjunte una imagen.');
    const motivo = ['Respuesta del solicitante desde su enlace', dicho].filter(Boolean).join(': ')
      + (adjuntos ? ` (adjuntó ${adjuntos === 1 ? 'un archivo' : `${adjuntos} archivos`})` : '');
    await c.query(
      `select set_config('app.usuario_id', '', true), set_config('app.ip', $1, true), set_config('app.motivo', $2, true)`,
      [ip ?? '', motivo],
    );
    const estado = await estadoInicial(c);
    await Ticket.actualizar(c, t.id, { estado });
    return { estado };
  });
}
