import type { Request, Response } from 'express';
import { z } from 'zod';
import { fechaISO } from '../utils/validacion.js';
import * as Tickets from '../services/ticket.service.js';
import * as Archivos from '../services/archivo.service.js';
import { invalido } from '../utils/errores.js';
import { direccionPublica } from '../utils/direccion.js';

const id = z.coerce.number().int().positive();
const opcional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess(v => (v === '' || v === undefined ? null : v), s.nullable());
const fecha = fechaISO;
const prioridad = z.enum(['baja', 'normal', 'alta', 'urgente']);

const esquemaSolicitud = z.object({
  solicitanteNombre: z.string().trim().min(3, 'Escriba su nombre.').max(120),
  areaId: z.coerce.number({ error: 'Elija su área.' }).int().positive('Elija su área.'),
  sedeId: opcional(id),
  contacto: opcional(z.string().trim().max(120)),
  titulo: z.string().trim().min(5, 'El título debe tener al menos 5 caracteres.').max(150),
  descripcion: z.string().trim().min(10, 'Describa lo que necesita (al menos 10 caracteres).').max(5000),
  tipoPiezaId: opcional(id),
  prioridad: prioridad.default('normal'),
  motivoUrgencia: opcional(z.string().trim().max(500)),
  fechaDeseada: opcional(fecha),
  // Campo trampa: invisible para las personas; si llega con texto, lo llenó un programa automático
  sitioWeb: z.string().optional(),
});

const esquemaInterno = esquemaSolicitud.extend({
  origen: z.enum(['verbal', 'interno_marketing']),
  solicitantePersonaId: opcional(id),
  areaDestinoId: opcional(id),
  confidencial: z.boolean().default(false),
});

const esquemaCodigo = z.string().trim().regex(/^TK-\d{4}-\d{5}$/i, 'El código tiene la forma TK-2026-00001.');

const esquemaFiltros = z.object({
  estado: z.union([z.string(), z.array(z.string())]).optional()
    .transform(v => (v === undefined ? undefined : (Array.isArray(v) ? v : v.split(',')).filter(Boolean))),
  texto: z.string().trim().max(100).optional(),
  mias: z.enum(['1', 'true']).optional().transform(v => !!v),
});

const esquemaAccion = z.object({
  areaDestinoId: opcional(id).optional(),
  asignadoPersonaId: opcional(id).optional(),
  prioridad: prioridad.optional(),
  motivoUrgencia: opcional(z.string().trim().max(500)).optional(),
  plazoAcordado: opcional(fecha).optional(),
  confidencial: z.boolean().optional(),
  motivo: opcional(z.string().trim().max(2000)).optional(),
  codigoOriginal: esquemaCodigo.optional(),
  resultado: z.enum(['conforme', 'con_observaciones', 'no_conforme']).optional(),
  canal: z.enum(Object.keys(Tickets.CANALES) as [Tickets.Canal, ...Tickets.Canal[]]).optional(),
});

const esquemaNombreAccion = z.enum([
  'aprobar', 'rechazar', 'pedir_info', 'retomar', 'duplicado', 'asignar',
  'iniciar', 'entregar', 'validar', 'cerrar_sin_respuesta', 'cancelar',
], { error: 'Acción no válida.' });

const esquemaValidacionPublica = z.object({
  clave: z.string().trim().min(10).max(100),
  resultado: z.enum(['conforme', 'con_observaciones', 'no_conforme'], { error: 'Elija una respuesta.' }),
  comentario: opcional(z.string().trim().max(2000)),
});

const clavePersonal = z.string({ error: 'Falta el enlace personal.' }).trim().min(10).max(100);

const esquemaRespuestaPublica = z.object({
  clave: clavePersonal,
  respuesta: opcional(z.string().trim().max(2000)),
});

const esquemaAdjuntoPublico = z.object({
  codigo: esquemaCodigo,
  clave: clavePersonal,
  nombre: z.string().trim().min(1, 'El archivo no tiene nombre.').max(255),
  declarado: opcional(z.coerce.number().int().nonnegative()),
});

/** Datos del usuario con sesión que necesita el servicio. */
const actual = (req: Request): Tickets.UsuarioActual => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  permisos: req.usuario!.permisos,
  ip: req.ip ?? null,
});

export async function crearPublica(req: Request, res: Response) {
  const { sitioWeb, ...datos } = esquemaSolicitud.parse(req.body);
  if (sitioWeb?.trim()) throw invalido('No se pudo enviar la solicitud.');
  const creada = await Tickets.crearDesdeFormulario(datos, req.ip ?? null);
  // direccion: con qué dirección armar el enlace de seguimiento (null = la misma con la que entró)
  res.status(201).json({ ...creada, direccion: direccionPublica(req) });
}

export async function consultarPublica(req: Request, res: Response) {
  res.json(await Tickets.consultarPublico(esquemaCodigo.parse(req.params.codigo)));
}

export async function validarPublica(req: Request, res: Response) {
  const codigo = esquemaCodigo.parse(req.params.codigo);
  const d = esquemaValidacionPublica.parse(req.body);
  res.json(await Tickets.validarPublico(codigo, d.clave, d.resultado, d.comentario, req.ip ?? null));
}

export async function responderPublica(req: Request, res: Response) {
  const codigo = esquemaCodigo.parse(req.params.codigo);
  const d = esquemaRespuestaPublica.parse(req.body);
  res.json(await Tickets.responderPublico(codigo, d.clave, d.respuesta, req.ip ?? null));
}

/** Termina de leer lo que el navegador está enviando antes de responderle con un rechazo. */
function drenar(req: Request) {
  if (req.readableEnded || req.destroyed) return Promise.resolve();
  return new Promise<void>(listo => {
    req.on('end', listo).on('close', listo).on('error', () => listo());
    req.resume();
  });
}

/**
 * Imagen de referencia que adjunta el solicitante. El cuerpo es el archivo tal cual; el nombre
 * y la clave del enlace personal viajan en cabeceras (la clave no queda en la dirección).
 */
export async function adjuntarPublica(req: Request, res: Response) {
  try {
    const d = esquemaAdjuntoPublico.parse({
      codigo: req.params.codigo, clave: req.get('x-clave'), nombre: nombreDeCabecera(req.get('x-nombre')),
      declarado: req.get('content-length'),
    });
    res.status(201).json(await Archivos.guardarAdjuntoSolicitante({ ...d, ip: req.ip ?? null }, req));
  } catch (e) {
    await drenar(req);
    throw e;
  }
}

function nombreDeCabecera(valor: string | undefined) {
  try { return decodeURIComponent(valor ?? ''); } catch { return ''; }
}

export async function registrarInterno(req: Request, res: Response) {
  const { sitioWeb: _ignorado, ...datos } = esquemaInterno.parse(req.body);
  res.status(201).json(await Tickets.registrarInterno(actual(req), datos));
}

export async function listar(req: Request, res: Response) {
  const filtros = esquemaFiltros.parse(req.query);
  res.json({ tickets: await Tickets.listar(actual(req), filtros), estados: Tickets.ESTADOS });
}

export async function detalle(req: Request, res: Response) {
  res.json(await Tickets.detalle(actual(req), esquemaCodigo.parse(req.params.codigo)));
}

export async function accion(req: Request, res: Response) {
  const codigo = esquemaCodigo.parse(req.params.codigo);
  const nombre = esquemaNombreAccion.parse(req.params.accion);
  res.json(await Tickets.ejecutarAccion(actual(req), codigo, nombre, esquemaAccion.parse(req.body ?? {})));
}
