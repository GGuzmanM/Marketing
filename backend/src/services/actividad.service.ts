import { bd, conContexto, type Consulta } from '../config/db.js';
import * as A from '../models/actividad.model.js';
import * as Catalogo from '../models/catalogo.model.js';
import * as Trabajos from './trabajo.service.js';
import type { Usuario } from './trabajo.service.js';
import { ErrorApp, invalido, noEncontrado, prohibido } from '../utils/errores.js';

export const ESTADOS: Record<A.EstadoActividad, string> = {
  programada: 'Programada', realizada: 'Realizada', cancelada: 'Cancelada',
};

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
/** Lunes de la semana de esa fecha. */
export const lunesDe = (fecha: string) => sumarDias(fecha, -((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Lo que llega de la pantalla al registrar o corregir una actividad. */
export interface Entrada {
  tipoActividadId: number;
  titulo: string;
  descripcion: string | null;
  trabajoCodigo: string | null;
  responsablePersonaId: number | null;
  fecha: string;
  horaInicio: string | null;
  horaFin: string | null;
  duracionMin: number | null;
  sedeId: number | null;
  lugarId: number | null;
  lugarTexto: string | null;
  /** Guardar el lugar escrito a mano para elegirlo la próxima vez */
  guardarLugar: boolean;
  estado: A.EstadoActividad;
  motivoCancelacion: string | null;
  participantes: number[];
  /** Talentos, doctores u otras personas que no son del equipo (texto libre hasta que exista el directorio) */
  otrasPersonas: string | null;
  confidencial: boolean;
}

export async function opciones() {
  const db = bd();
  return { tipos: await A.tipos(db), lugares: await A.lugares(db), estados: ESTADOS };
}

/** Puede registrar a nombre de otra persona y corregir lo de cualquiera: líderes y coordinación. */
const dirige = (u: Usuario) => u.permisos.includes('trabajo.reasignar');

function vista(u: Usuario, a: A.Actividad, participantes: A.Participante[]) {
  const equipo = participantes.filter(p => p.actividad_id === a.id);
  const interviene = a.responsable_persona_id === u.personaId || equipo.some(p => p.persona_id === u.personaId);
  const { trabajo_id: _trabajoId, creado_por: creadoPor, datos, ...resto } = a;
  return {
    ...resto,
    otras_personas: datos.otras_personas ?? null,
    motivo_cancelacion: datos.motivo_cancelacion ?? null,
    participantes: equipo.map(p => ({ persona_id: p.persona_id, nombre: p.nombre })),
    puedeEditar: u.permisos.includes('actividad.registrar') && (interviene || creadoPor === u.id || dirige(u)),
  };
}

export interface Consulta_ {
  desde: string | null;
  hasta: string | null;
  personaId: number | null;
  tipoId: number | null;
  estados: A.EstadoActividad[] | null;
  trabajoCodigo: string | null;
}

/** Actividades de un rango de fechas (por defecto, la semana en curso) y las horas de cada persona. */
export async function listar(u: Usuario, f: Consulta_) {
  const db = bd();
  const desde = f.desde ?? lunesDe(hoy());
  const hasta = f.hasta ?? sumarDias(desde, 6);
  if (hasta < desde) throw invalido('La fecha final es anterior a la inicial.');
  if (sumarDias(desde, 92) < hasta) throw invalido('Consulte como máximo tres meses a la vez.');
  let trabajoId: number | null = null;
  if (f.trabajoCodigo) trabajoId = (await Trabajos.cargar(db, u, f.trabajoCodigo)).t.id;

  const filas = await A.listar(db, {
    desde, hasta, personaId: f.personaId, tipoId: f.tipoId, estados: f.estados, trabajoId,
    veConfidencial: u.permisos.includes('confidencial.ver'), miPersonaId: u.personaId, miUsuarioId: u.id,
  });
  const participantes = await A.participantes(db, filas.map(a => a.id));
  const actividades = filas.map(a => vista(u, a, participantes));

  // Las horas cuentan para cada persona que estuvo: quien la llevó y quienes participaron
  const horas = new Map<number, { persona_id: number; nombre: string; realizadas_min: number; programadas_min: number; actividades: number }>();
  for (const a of actividades) {
    if (a.estado === 'cancelada') continue;
    const personas = [{ persona_id: a.responsable_persona_id, nombre: a.responsable }, ...a.participantes.filter(p => p.persona_id !== a.responsable_persona_id)];
    for (const p of personas) {
      const h = horas.get(p.persona_id) ?? { persona_id: p.persona_id, nombre: p.nombre, realizadas_min: 0, programadas_min: 0, actividades: 0 };
      h.actividades++;
      if (a.estado === 'realizada') h.realizadas_min += a.duracion_min ?? 0;
      else h.programadas_min += a.duracion_min ?? 0;
      horas.set(p.persona_id, h);
    }
  }
  return {
    desde, hasta, actividades,
    horas: [...horas.values()].sort((a, b) => b.realizadas_min + b.programadas_min - (a.realizadas_min + a.programadas_min) || a.nombre.localeCompare(b.nombre)),
    puedeRegistrar: u.permisos.includes('actividad.registrar'),
    puedeRegistrarPorOtro: dirige(u),
  };
}

/** Revisa lo que llega y lo deja listo para guardar. `c` es la transacción en curso. */
async function preparar(c: Consulta, u: Usuario, d: Entrada, anterior: A.Actividad | null): Promise<A.DatosActividad> {
  const tipo = await A.tipo(c, d.tipoActividadId);
  if (!tipo && anterior?.tipo_actividad_id !== d.tipoActividadId) throw invalido('Elija el tipo de actividad.');

  // Quién la lleva: uno mismo, salvo que quien dirige la registre o reasigne a nombre de otra persona
  const responsable = d.responsablePersonaId ?? anterior?.responsable_persona_id ?? u.personaId;
  const cambiaResponsable = anterior
    ? responsable !== anterior.responsable_persona_id
    : responsable !== u.personaId;
  if (cambiaResponsable) {
    if (!dirige(u)) throw prohibido('Solo quien dirige el equipo puede registrar o reasignar una actividad a nombre de otra persona. Agréguela como participante.');
    if (!(await Catalogo.esPersonaDeMarketing(c, responsable))) throw invalido('El responsable debe ser una persona activa de Marketing.');
  }

  // Horas y duración
  if ((d.horaInicio && !d.horaFin && d.estado === 'realizada' && !d.duracionMin)) throw invalido('Indique a qué hora terminó o cuánto duró.');
  if (d.horaFin && !d.horaInicio) throw invalido('Indique la hora de inicio.');
  let duracion = d.duracionMin;
  if (d.horaInicio && d.horaFin) {
    if (minutos(d.horaFin) <= minutos(d.horaInicio)) throw invalido('La hora de fin debe ser posterior a la de inicio. Si pasó de medianoche, regístrela en dos partes.');
    duracion = minutos(d.horaFin) - minutos(d.horaInicio);
  }
  if (duracion != null && duracion > 24 * 60) throw invalido('Una actividad no puede durar más de un día. Regístrela por día.');
  if (d.estado === 'realizada') {
    if (!duracion) throw invalido('Indique cuánto duró: las horas de inicio y fin, o la duración.');
    if (d.fecha > hoy()) throw invalido('Una actividad realizada no puede tener fecha futura. Si está planificada, déjela como programada.');
  }

  // Dónde (si no cambió el valor histórico ya guardado, se permite aunque luego se desactivara)
  if (d.sedeId && d.sedeId !== anterior?.sede_id && !(await A.sedeActiva(c, d.sedeId))) throw invalido('La sede indicada no existe.');
  if (d.lugarId && d.lugarId !== anterior?.lugar_id && !(await A.lugarActivo(c, d.lugarId))) throw invalido('El lugar indicado no existe.');
  let lugarId = d.lugarId;
  let lugarTexto = d.lugarId ? null : d.lugarTexto;
  if (lugarTexto && d.guardarLugar) {
    lugarId = await A.buscarOCrearLugar(c, lugarTexto);
    lugarTexto = null;
  }
  if (tipo?.requiere_lugar && d.estado !== 'cancelada' && !d.sedeId && !lugarId && !lugarTexto) {
    throw invalido(`Indique dónde es: ${tipo.nombre.toLowerCase()} necesita una sede o un lugar.`);
  }

  // Trabajo relacionado: tiene que poder verlo. Si es confidencial, la actividad también lo es.
  let trabajoId: number | null = null;
  let confidencial = d.confidencial;
  if (d.trabajoCodigo) {
    if (anterior?.trabajo_codigo?.toUpperCase() === d.trabajoCodigo.toUpperCase()) {
      trabajoId = anterior.trabajo_id;
      const { rows } = await c.query<{ confidencial: boolean }>('select confidencial from flujo.trabajo where id = $1', [trabajoId]);
      if (rows[0]?.confidencial) confidencial = true;
    } else {
      const { t } = await Trabajos.cargar(c, u, d.trabajoCodigo);
      trabajoId = t.id;
      if (t.confidencial) confidencial = true;
    }
  }
  if (anterior?.confidencial && !confidencial) {
    if (!dirige(u) || !u.permisos.includes('confidencial.ver')) {
      throw prohibido('Solo quien coordina con acceso a confidenciales puede quitar la marca de confidencial.');
    }
  }

  if (d.estado === 'cancelada' && !anterior) throw invalido('Una actividad nueva no puede nacer cancelada.');
  const datos = {
    ...(anterior?.datos ?? {}),
    otras_personas: d.otrasPersonas ?? undefined,
    motivo_cancelacion: d.estado === 'cancelada' ? d.motivoCancelacion ?? undefined : undefined,
  };

  return {
    tipoActividadId: d.tipoActividadId, titulo: d.titulo, descripcion: d.descripcion, trabajoId, responsablePersonaId: responsable,
    fecha: d.fecha, horaInicio: d.horaInicio, horaFin: d.horaInicio ? d.horaFin : null, duracionMin: duracion ?? null,
    sedeId: d.sedeId, lugarId, lugarTexto, estado: d.estado, datos, confidencial,
  };
}

async function fijarEquipo(c: Consulta, actividadId: number, responsable: number, pedidos: number[], existentes: number[] = []) {
  const unicos = [...new Set(pedidos)].filter(p => p !== responsable);
  const actuales = new Set(existentes);
  const nuevos = unicos.filter(p => !actuales.has(p));
  if (nuevos.length) {
    const activos = await A.personasActivas(c, nuevos);
    if (activos.length !== nuevos.length) throw invalido('Alguno de los participantes ya no está activo. Revise la lista.');
  }
  await A.fijarParticipantes(c, actividadId, unicos);
}

async function unaVista(c: Consulta, u: Usuario, id: number) {
  const a = (await A.buscar(c, id))!;
  return vista(u, a, await A.participantes(c, [id]));
}

export async function crear(u: Usuario, d: Entrada) {
  return conContexto({ usuarioId: u.id, ip: u.ip, motivo: 'Actividad registrada' }, async c => {
    const datos = await preparar(c, u, d, null);
    const id = await A.crear(c, datos);
    await fijarEquipo(c, id, datos.responsablePersonaId, d.participantes);
    return unaVista(c, u, id);
  });
}

export async function editar(u: Usuario, id: number, d: Entrada) {
  return conContexto({ usuarioId: u.id, ip: u.ip, motivo: d.estado === 'cancelada' ? 'Actividad cancelada' : 'Actividad actualizada' }, async c => {
    const anterior = await A.buscar(c, id, true);
    if (!anterior) throw noEncontrado('No existe esa actividad.');
    const equipo = await A.participantes(c, [id]);
    const interviene = anterior.responsable_persona_id === u.personaId || equipo.some(p => p.persona_id === u.personaId);
    if (anterior.confidencial && !interviene && anterior.creado_por !== u.id && !u.permisos.includes('confidencial.ver')) {
      throw noEncontrado('No existe esa actividad.');
    }
    if (!interviene && anterior.creado_por !== u.id && !dirige(u)) throw prohibido('Solo quienes participan o quien dirige el equipo pueden cambiar esta actividad.');
    // Lo ya hecho en semanas anteriores no se reescribe sin que quede a cargo de quien dirige
    if (anterior.estado === 'realizada' && anterior.fecha < lunesDe(sumarDias(hoy(), -7)) && !dirige(u)) {
      throw new ErrorApp(409, 'Esta actividad es de hace más de una semana. Pídale a quien dirige el equipo que la corrija.', 'estado');
    }
    const datos = await preparar(c, u, d, anterior);
    const existentes = equipo.map(p => p.persona_id);
    const pedidosSinResp = [...new Set(d.participantes)].filter(p => p !== datos.responsablePersonaId).sort((a, b) => a - b);
    const existentesOrden = [...existentes].filter(p => p !== datos.responsablePersonaId).sort((a, b) => a - b);
    const cambiaEquipo = pedidosSinResp.length !== existentesOrden.length || pedidosSinResp.some((p, i) => p !== existentesOrden[i]);
    if (anterior.confidencial && cambiaEquipo && !dirige(u) && anterior.responsable_persona_id !== u.personaId) {
      throw prohibido('Solo el responsable o quien dirige puede cambiar participantes de una actividad confidencial.');
    }
    await A.actualizar(c, id, datos);
    await fijarEquipo(c, id, datos.responsablePersonaId, d.participantes, existentes);
    return unaVista(c, u, id);
  });
}
