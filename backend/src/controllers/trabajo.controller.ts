import type { Request, Response } from 'express';
import { z } from 'zod';
import { fechaISO, limpiarIp } from '../utils/validacion.js';
import * as Trabajos from '../services/trabajo.service.js';

const id = z.coerce.number().int().positive();
const opcional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess(v => (v === '' || v === undefined ? null : v), s.nullable());
const fecha = fechaISO;
const prioridad = z.enum(['baja', 'normal', 'alta', 'urgente']);
const enlace = z.string().trim().max(500).regex(/^https?:\/\/\S+$/i, 'El enlace debe empezar con http:// o https://');
const codigoTrabajo = z.string().trim().regex(/^TR-\d{4}-\d{5}$/i, 'El código tiene la forma TR-2026-00001.');
const codigoTicket = z.string().trim().regex(/^TK-\d{4}-\d{5}$/i, 'El código tiene la forma TK-2026-00001.');
const datosPieza = z.record(z.string().max(40), z.union([z.string().max(200), z.number()]))
  .refine(r => Object.keys(r).length <= 30, 'Demasiados datos adicionales.')
  .default({});

const esquemaNuevo = z.object({
  plantillaId: z.coerce.number({ error: 'Elija el flujo.' }).int().positive('Elija el flujo.'),
  ticketCodigo: opcional(codigoTicket),
  titulo: z.string().trim().min(5, 'El título debe tener al menos 5 caracteres.').max(150),
  descripcion: opcional(z.string().trim().max(5000)),
  tipoPiezaId: opcional(id),
  datos: datosPieza,
  responsablePersonaId: z.coerce.number({ error: 'Elija al responsable.' }).int().positive('Elija al responsable.'),
  prioridad: prioridad.default('normal'),
  fechaCompromiso: opcional(fecha),
  usaIa: z.boolean().default(false),
  confidencial: z.boolean().default(false),
  implicados: z.array(id).max(20).default([]),
});

const esquemaCambios = z.object({
  titulo: z.string().trim().min(5, 'El título debe tener al menos 5 caracteres.').max(150).optional(),
  descripcion: opcional(z.string().trim().max(5000)).optional(),
  tipoPiezaId: opcional(id).optional(),
  datos: datosPieza.optional(),
  responsablePersonaId: id.optional(),
  prioridad: prioridad.optional(),
  fechaCompromiso: opcional(fecha).optional(),
  usaIa: z.boolean().optional(),
  confidencial: z.boolean().optional(),
  implicados: z.array(id).max(20).optional(),
});

const ESTADOS_TRABAJO = new Set(Object.keys(Trabajos.ESTADOS));
const esquemaFiltros = z.object({
  estado: z.union([z.string(), z.array(z.string())]).optional()
    .transform(v => (v === undefined ? undefined : (Array.isArray(v) ? v : v.split(',')).filter(Boolean)))
    .refine(v => !v || v.every(e => ESTADOS_TRABAJO.has(e)), 'Estado de trabajo no válido.'),
  texto: z.string().trim().max(100).optional(),
  mias: z.enum(['1', 'true']).optional().transform(v => !!v),
  ticket: codigoTicket.optional(),
});

const esquemaAccion = z.object({
  motivo: opcional(z.string().trim().max(1000)).optional(),
  motivoId: opcional(id).optional(),
});
const nombreAccion = z.enum(['iniciar', 'pausar', 'reanudar', 'descartar'], { error: 'Acción no válida.' });

const esquemaVersion = z.object({
  contenidoTexto: opcional(z.string().max(100_000, 'El texto es demasiado largo.')).optional(),
  enlaceExterno: opcional(enlace).optional(),
  notas: opcional(z.string().trim().max(2000)).optional(),
});

const esquemaTerminar = z.object({
  publicacion: z.object({
    tipo: z.enum(Object.keys(Trabajos.TIPOS_PUBLICACION) as [Trabajos.TipoPublicacion, ...Trabajos.TipoPublicacion[]], { error: 'Indique qué se hizo.' }),
    canalId: z.coerce.number({ error: 'Elija el canal.' }).int().positive('Elija el canal.'),
    fecha,
    enlace: opcional(enlace),
    cantidad: opcional(z.coerce.number().int().positive('La cantidad debe ser mayor que cero.')),
    sedeId: opcional(id),
    notas: opcional(z.string().trim().max(1000)),
  }).optional(),
});

const esquemaDecision = z.object({
  decision: z.enum(['aprobado', 'observado', 'rechazado'], { error: 'Elija una decisión.' }),
  // Nivel que la persona tenía en pantalla: si ya se decidió, el envío repetido no pasa al siguiente
  nivel: opcional(z.coerce.number().int().positive()).optional(),
  motivoId: opcional(id).optional(),
  comentario: opcional(z.string().trim().max(2000)).optional(),
  etapaRetornoId: opcional(id).optional(),
  canal: opcional(z.enum(Object.keys(Trabajos.CANALES_DECISION) as [Trabajos.CanalDecision, ...Trabajos.CanalDecision[]])).optional(),
  enNombreDePersonaId: opcional(id).optional(),
  evidenciaUuid: opcional(z.string().uuid('La evidencia adjunta no es válida.')).optional(),
});

const actual = (req: Request): Trabajos.Usuario => ({
  id: req.usuario!.id,
  personaId: req.usuario!.persona_id,
  roles: req.usuario!.roles,
  permisos: req.usuario!.permisos,
  ip: limpiarIp(req.ip),
});
const codigo = (req: Request) => codigoTrabajo.parse(req.params.codigo);

export async function opciones(_req: Request, res: Response) {
  res.json(await Trabajos.opciones());
}

export async function listar(req: Request, res: Response) {
  const f = esquemaFiltros.parse(req.query);
  res.json({ trabajos: await Trabajos.listar(actual(req), { estados: f.estado, texto: f.texto, mias: f.mias, ticket: f.ticket }), estados: Trabajos.ESTADOS });
}

export async function resumen(req: Request, res: Response) {
  res.json(await Trabajos.resumen(actual(req)));
}

export async function pendientes(req: Request, res: Response) {
  res.json({ pendientes: await Trabajos.pendientes(actual(req)) });
}

export async function guiones(req: Request, res: Response) {
  const buscado = z.string().trim().min(3, 'Escriba al menos 3 letras.').max(100).parse(req.query.texto);
  res.json({ resultados: await Trabajos.buscarGuiones(actual(req), buscado) });
}

export async function crear(req: Request, res: Response) {
  res.status(201).json(await Trabajos.crear(actual(req), esquemaNuevo.parse(req.body)));
}

export async function detalle(req: Request, res: Response) {
  res.json(await Trabajos.detalle(actual(req), codigo(req)));
}

export async function editar(req: Request, res: Response) {
  res.json(await Trabajos.editar(actual(req), codigo(req), esquemaCambios.parse(req.body)));
}

export async function accion(req: Request, res: Response) {
  res.json(await Trabajos.ejecutarAccion(actual(req), codigo(req), nombreAccion.parse(req.params.accion), esquemaAccion.parse(req.body ?? {})));
}

export async function asignarEtapa(req: Request, res: Response) {
  const { responsablePersonaId } = z.object({ responsablePersonaId: id }).parse(req.body);
  res.json(await Trabajos.asignarEtapa(actual(req), codigo(req), id.parse(req.params.etapaId), responsablePersonaId));
}

export async function terminarEtapa(req: Request, res: Response) {
  res.json(await Trabajos.terminarEtapa(actual(req), codigo(req), id.parse(req.params.etapaId), esquemaTerminar.parse(req.body ?? {})));
}

export async function omitirEtapa(req: Request, res: Response) {
  const { motivo } = esquemaAccion.parse(req.body ?? {});
  res.json(await Trabajos.omitirEtapa(actual(req), codigo(req), id.parse(req.params.etapaId), motivo ?? null));
}

export async function guardarVersion(req: Request, res: Response) {
  res.json(await Trabajos.guardarVersion(actual(req), codigo(req), id.parse(req.params.versionId), esquemaVersion.parse(req.body)));
}

export async function decidir(req: Request, res: Response) {
  res.json(await Trabajos.decidir(actual(req), codigo(req), id.parse(req.params.versionId), esquemaDecision.parse(req.body)));
}

export async function comentar(req: Request, res: Response) {
  const { cuerpo } = z.object({ cuerpo: z.string().trim().min(1, 'Escriba el comentario.').max(2000) }).parse(req.body);
  res.status(201).json(await Trabajos.comentar(actual(req), codigo(req), cuerpo));
}
