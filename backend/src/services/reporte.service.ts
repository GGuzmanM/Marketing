import { bd } from '../config/db.js';
import * as R from '../models/reporte.model.js';
import type { Usuario } from './trabajo.service.js';
import { invalido, noEncontrado, prohibido } from '../utils/errores.js';
import { hoyLima } from '../utils/validacion.js';

/** Ve el resumen de cualquier persona: Gerencia, Coordinación, líderes, Controller y TI. El resto, solo el suyo. */
const veAlEquipo = (u: Usuario) => u.permisos.includes('reporte.ver');

const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

/** Sin fechas se muestra el mes en curso. Como máximo un año a la vez. */
function periodo(f: { desde?: string; hasta?: string }): R.Periodo {
  const hoy = hoyLima();
  const hasta = f.hasta ?? (f.desde ? sumarDias(f.desde, 30) : hoy);
  const desde = f.desde ?? `${hasta.slice(0, 8)}01`;
  if (hasta < desde) throw invalido('La fecha final es anterior a la inicial.');
  if (sumarDias(desde, 366) < hasta) throw invalido('Consulte como máximo un año a la vez.');
  return { desde, hasta };
}

const acceso = (u: Usuario): R.Acceso => ({
  veConfidencial: u.permisos.includes('confidencial.ver'), personaId: u.personaId, usuarioId: u.id,
});

interface Hechos {
  trabajos: R.FilaTrabajo[];
  versiones: R.FilaVersion[];
  decisiones: R.FilaDecision[];
  publicaciones: R.FilaPublicacion[];
  actividades: R.FilaActividad[];
  solicitudes: R.FilaSolicitud[];
}

async function leer(personaId: number | null, p: R.Periodo, a: R.Acceso): Promise<Hechos> {
  const db = bd();
  const [trabajos, versiones, decisiones, publicaciones, actividades, solicitudes] = await Promise.all([
    R.trabajos(db, personaId, p, a), R.versiones(db, personaId, p, a), R.decisiones(db, personaId, p, a),
    R.publicaciones(db, personaId, p, a), R.actividades(db, personaId, p, a), R.solicitudes(db, personaId, p, a),
  ]);
  return { trabajos, versiones, decisiones, publicaciones, actividades, solicitudes };
}

const ABIERTOS = new Set(['pendiente', 'en_curso', 'en_revision', 'por_corregir', 'en_pausa']);

/** Los números de una persona. El detalle y la tabla del equipo usan esta misma cuenta. */
function totalizar(h: Hechos) {
  const propias = h.decisiones.filter(d => d.papel === 'decidio');
  const versiones = h.versiones.filter(v => v.tipo_etapa === 'produccion');
  const realizadas = h.actividades.filter(a => a.estado === 'realizada');
  const programadas = h.actividades.filter(a => a.estado === 'programada');
  const minutos = (lista: R.FilaActividad[]) => lista.reduce((s, a) => s + (a.duracion_min ?? 0), 0);

  const porTipo = new Map<string, { tipo: string; color: string | null; cantidad: number; minutos: number }>();
  for (const a of realizadas) {
    const t = porTipo.get(a.tipo) ?? { tipo: a.tipo, color: a.color, cantidad: 0, minutos: 0 };
    t.cantidad++;
    t.minutos += a.duracion_min ?? 0;
    porTipo.set(a.tipo, t);
  }
  const porTipoPublicacion: Record<string, number> = {};
  for (const p of h.publicaciones) porTipoPublicacion[p.tipo] = (porTipoPublicacion[p.tipo] ?? 0) + 1;

  return {
    trabajos: {
      participa: h.trabajos.length,
      responsable: h.trabajos.filter(t => t.es_responsable).length,
      terminados: h.trabajos.filter(t => t.terminado_en_periodo).length,
      descartados: h.trabajos.filter(t => t.descartado_en_periodo).length,
      abiertos: h.trabajos.filter(t => ABIERTOS.has(t.estado)).length,
    },
    versiones: {
      enviadas: versiones.length,
      aprobadas: versiones.filter(v => v.estado === 'aprobada').length,
      conCambios: versiones.filter(v => v.estado === 'observada' || v.estado === 'rechazada').length,
      enRevision: versiones.filter(v => v.estado === 'enviada').length,
      pasosRegistrados: h.versiones.length - versiones.length,
    },
    decisiones: {
      total: propias.length,
      aprobo: propias.filter(d => d.decision === 'aprobado').length,
      observo: propias.filter(d => d.decision === 'observado').length,
      rechazo: propias.filter(d => d.decision === 'rechazado').length,
      dePiezas: propias.filter(d => d.sobre === 'pieza').length,
      deSolicitudes: propias.filter(d => d.sobre === 'solicitud').length,
      /** Suyas, pero las anotó otra persona (se lo dijo por WhatsApp, de palabra, etc.) */
      anotadasPorOtro: propias.filter(d => d.registrado_por_tercero).length,
      /** De otras personas, anotadas por ella */
      anotoDeOtros: h.decisiones.length - propias.length,
    },
    publicaciones: { total: h.publicaciones.length, porTipo: porTipoPublicacion },
    actividades: {
      realizadas: realizadas.length,
      minutos: minutos(realizadas),
      programadas: programadas.length,
      minutosProgramados: minutos(programadas),
      canceladas: h.actividades.filter(a => a.estado === 'cancelada').length,
      porTipo: [...porTipo.values()].sort((a, b) => b.minutos - a.minutos || a.tipo.localeCompare(b.tipo)),
    },
    solicitudes: {
      asignadas: h.solicitudes.filter(s => s.papel === 'asignada').length,
      cerradas: h.solicitudes.filter(s => s.papel === 'asignada' && s.cerrada_en_periodo).length,
      registradas: h.solicitudes.filter(s => s.papel === 'registro').length,
    },
  };
}
export type Totales = ReturnType<typeof totalizar>;

const tieneMovimiento = (t: Totales) =>
  t.trabajos.participa + t.versiones.enviadas + t.versiones.pasosRegistrados + t.decisiones.total + t.decisiones.anotoDeOtros
  + t.publicaciones.total + t.actividades.realizadas + t.actividades.programadas + t.solicitudes.asignadas + t.solicitudes.registradas > 0;

/** A quién puede consultar quien pregunta. */
export async function personas(u: Usuario) {
  const todas = await R.personas(bd());
  return {
    veAlEquipo: veAlEquipo(u),
    personas: veAlEquipo(u) ? todas : todas.filter(p => p.id === u.personaId),
  };
}

/** Una fila por persona con sus números del periodo (para comparar de un vistazo y entrar al detalle). */
export async function equipo(u: Usuario, f: { desde?: string; hasta?: string }) {
  if (!veAlEquipo(u)) throw prohibido('No tiene permiso para ver el resumen del equipo.');
  const p = periodo(f);
  const [todas, hechos] = await Promise.all([R.personas(bd()), leer(null, p, acceso(u))]);
  const de = <T extends { persona_id: number }>(filas: T[], id: number) => filas.filter(x => x.persona_id === id);
  const filas = todas.map(per => ({
    persona: per,
    totales: totalizar({
      trabajos: de(hechos.trabajos, per.id), versiones: de(hechos.versiones, per.id), decisiones: de(hechos.decisiones, per.id),
      publicaciones: de(hechos.publicaciones, per.id), actividades: de(hechos.actividades, per.id), solicitudes: de(hechos.solicitudes, per.id),
    }),
  })).filter(x => x.persona.activo || tieneMovimiento(x.totales));
  return { ...p, personas: filas };
}

/** Todo lo que hizo una persona en el periodo, con el detalle para abrir cada trabajo o solicitud. */
export async function dePersona(u: Usuario, personaId: number, f: { desde?: string; hasta?: string }) {
  if (personaId !== u.personaId && !veAlEquipo(u)) throw prohibido('Solo puede ver su propio resumen.');
  const p = periodo(f);
  const persona = (await R.personas(bd())).find(x => x.id === personaId);
  if (!persona) throw noEncontrado('No existe esa persona.');
  const hechos = await leer(personaId, p, acceso(u));
  const sinPersona = <T extends { persona_id: number }>(filas: T[]) => filas.map(({ persona_id: _persona, ...resto }) => resto);
  return {
    ...p,
    persona,
    totales: totalizar(hechos),
    trabajos: sinPersona(hechos.trabajos),
    versiones: sinPersona(hechos.versiones),
    decisiones: sinPersona(hechos.decisiones),
    publicaciones: sinPersona(hechos.publicaciones),
    actividades: sinPersona(hechos.actividades),
    solicitudes: sinPersona(hechos.solicitudes),
  };
}
