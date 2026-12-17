import { bd, type Consulta } from '../config/db.js';
import * as T from '../models/trabajo.model.js';
import * as Ticket from '../models/ticket.model.js';
import * as Catalogo from '../models/catalogo.model.js';
import * as Archivo from '../models/archivo.model.js';
import * as Archivos from './archivo.service.js';
import { obtenerParametro } from '../models/parametro.model.js';
import { ErrorApp, invalido, noEncontrado, prohibido } from '../utils/errores.js';

export interface Usuario {
  id: number;
  personaId: number;
  roles: string[];
  permisos: string[];
  ip: string | null;
}

export const ESTADOS: Record<T.EstadoTrabajo, string> = {
  pendiente: 'Por empezar',
  en_curso: 'En curso',
  en_revision: 'En revisión',
  por_corregir: 'Por corregir',
  aprobado: 'Aprobado',
  publicado: 'Publicado',
  entregado: 'Entregado',
  en_pausa: 'En pausa',
  descartado: 'Descartado',
};
/** Estados en los que ya no se trabaja la pieza. */
const CERRADOS: T.EstadoTrabajo[] = ['aprobado', 'publicado', 'entregado', 'descartado'];

/** Por qué medio comunicó su decisión quien aprueba, cuando otra persona la registra (RN-06). */
export const CANALES_DECISION = {
  whatsapp: 'por WhatsApp', verbal: 'de palabra', llamada: 'por llamada', correo: 'por correo', reunion: 'en una reunión',
} as const;
export type CanalDecision = keyof typeof CANALES_DECISION;

export const TIPOS_PUBLICACION = {
  publicado: 'Publicado', impreso: 'Impreso', entregado: 'Entregado', instalado: 'Instalado',
} as const;
export type TipoPublicacion = keyof typeof TIPOS_PUBLICACION;

interface CampoPieza { clave: string; etiqueta: string; tipo: 'texto' | 'numero' | 'opcion'; opciones?: string[]; ayuda?: string }

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
const texto = (v?: string | null) => v?.trim() || null;
const conflicto = (m: string) => new ErrorApp(409, m, 'estado');

/** Quién y por qué: lo leen los triggers de auditoría e historial. */
const fijar = (c: Consulta, u: Usuario, motivo: string | null) => c.query(
  `select set_config('app.usuario_id', $1, true), set_config('app.ip', $2, true), set_config('app.motivo', $3, true)`,
  [String(u.id), u.ip ?? '', (motivo ?? '').slice(0, 600)],
);

export async function cargar(c: Consulta, u: Usuario, codigo: string, bloquear = false) {
  const t = await T.buscarPorCodigo(c, codigo, bloquear);
  if (!t) throw noEncontrado('No existe un trabajo con ese código.');
  const participa = await T.participa(c, t.id, u.personaId);
  if (t.confidencial && !u.permisos.includes('confidencial.ver') && !participa) {
    throw noEncontrado('No existe un trabajo con ese código.');
  }
  return { t, participa };
}

/** Edita quien participa del trabajo, o quien puede reasignar (líderes y coordinación). */
export const puedeEditar = (u: Usuario, participa: boolean) =>
  u.permisos.includes('trabajo.editar') && (participa || u.permisos.includes('trabajo.reasignar'));

// ---------------------------------------------------------------------
// Opciones y listados
// ---------------------------------------------------------------------
export async function opciones() {
  const db = bd();
  return {
    plantillas: await T.plantillas(db),
    camposPorGrupo: await obtenerParametro<Record<string, CampoPieza[]>>(db, 'trabajo.campos_por_grupo', {}),
    motivos: await Catalogo.motivos(db),
    canales: await Catalogo.canales(db),
    estados: ESTADOS,
    canalesDecision: CANALES_DECISION,
    tiposPublicacion: TIPOS_PUBLICACION,
  };
}

export async function listar(u: Usuario, f: { estados?: string[]; texto?: string; mias?: boolean; ticket?: string }) {
  const db = bd();
  let ticketId: number | undefined;
  if (f.ticket) {
    const tk = await Ticket.buscarPorCodigo(db, f.ticket);
    if (!tk) return [];
    ticketId = tk.id;
  }
  return T.listar(db, {
    estados: f.estados, texto: f.texto, ticketId,
    participa: f.mias ? u.personaId : undefined,
    verConfidenciales: u.permisos.includes('confidencial.ver'),
    personaId: u.personaId,
    limite: 300,
  });
}

export async function buscarGuiones(u: Usuario, buscado: string) {
  return T.buscarGuiones(bd(), { texto: buscado, verConfidenciales: u.permisos.includes('confidencial.ver'), personaId: u.personaId });
}

/** Contadores para la pantalla de inicio (sin cargar adjuntos ni hacer N+1). */
export async function resumen(u: Usuario) {
  const db = bd();
  const verConfidenciales = u.permisos.includes('confidencial.ver');
  const filas = await T.contarPorEstado(db, { verConfidenciales, personaId: u.personaId });
  const total = (estados: string[]) => filas.filter(f => estados.includes(f.estado)).reduce((s, f) => s + f.total, 0);
  const mios = (estados: string[]) => filas.filter(f => estados.includes(f.estado)).reduce((s, f) => s + f.mios, 0);
  const abiertos = ['pendiente', 'en_curso', 'por_corregir', 'en_revision'];

  const enRev = await T.pendientesDeDecision(db, { verConfidenciales, personaId: u.personaId });
  let porDecidir = 0;
  if (enRev.length) {
    const delegaciones = await T.delegacionesPiezas(db, u.personaId);
    for (const f of enRev) {
      const cap = capacidad(u, f, f.solicitante_persona_id, delegaciones);
      const propio = !f.permite_autoaprobacion && f.autor_persona_id === u.personaId;
      if ((cap.directa || cap.delegacion) && !propio) porDecidir++;
    }
  }
  return {
    enCurso: total(['pendiente', 'en_curso']),
    enRevision: total(['en_revision']),
    porCorregir: total(['por_corregir']),
    mios: mios(abiertos),
    porDecidir,
  };
}

// ---------------------------------------------------------------------
// Crear y editar
// ---------------------------------------------------------------------
export interface DatosTrabajo {
  plantillaId: number;
  ticketCodigo?: string | null;
  titulo: string;
  descripcion?: string | null;
  tipoPiezaId?: number | null;
  datos?: Record<string, unknown>;
  responsablePersonaId: number;
  prioridad: 'baja' | 'normal' | 'alta' | 'urgente';
  fechaCompromiso?: string | null;
  usaIa?: boolean;
  confidencial?: boolean;
  /** Quienes lo hacen junto al responsable */
  implicados?: number[];
}

/** Deja solo los campos definidos para el grupo de la pieza y revisa su formato. */
async function limpiarDatos(c: Consulta, tipoPiezaId: number | null, datos: Record<string, unknown> | undefined) {
  if (!tipoPiezaId) return {};
  const grupo = await Catalogo.grupoTipoPieza(c, tipoPiezaId);
  if (!grupo) throw invalido('El tipo de pieza elegido no existe.');
  const campos = (await obtenerParametro<Record<string, CampoPieza[]>>(c, 'trabajo.campos_por_grupo', {}))[grupo] ?? [];
  const limpio: Record<string, string> = {};
  for (const campo of campos) {
    const valor = String(datos?.[campo.clave] ?? '').trim().slice(0, 200);
    if (!valor) continue;
    if (campo.tipo === 'numero' && !/^\d+([.,]\d+)?$/.test(valor)) throw invalido(`"${campo.etiqueta}" debe ser un número.`);
    if (campo.tipo === 'opcion' && !campo.opciones?.includes(valor)) throw invalido(`Elija una opción válida en "${campo.etiqueta}".`);
    limpio[campo.clave] = valor;
  }
  return limpio;
}

export async function crear(u: Usuario, d: DatosTrabajo) {
  return bd().transaccion(async c => {
    const plantilla = (await T.plantillas(c)).find(p => p.id === d.plantillaId);
    if (!plantilla) throw invalido('Elija el flujo que seguirá el trabajo.');
    if (!(await Catalogo.esPersonaDeMarketing(c, d.responsablePersonaId))) {
      throw invalido('El responsable debe ser una persona activa de Marketing.');
    }
    if (d.fechaCompromiso && d.fechaCompromiso < hoy()) throw invalido('La fecha de compromiso no puede ser anterior a hoy.');
    const datos = await limpiarDatos(c, d.tipoPiezaId ?? null, d.datos);
    const implicados = [...new Set(d.implicados ?? [])].filter(p => p !== d.responsablePersonaId);
    if (implicados.length) {
      const activos = await Catalogo.personasActivas(c, implicados);
      if (activos.length !== implicados.length) throw invalido('Una de las personas del equipo no existe o está inactiva.');
    }

    let ticket: Ticket.TicketDetalle | null = null;
    if (d.ticketCodigo) {
      ticket = await Ticket.buscarPorCodigo(c, d.ticketCodigo, true);
      const visible = ticket && (!ticket.confidencial || u.permisos.includes('confidencial.ver') || ticket.asignado_persona_id === u.personaId);
      if (!ticket || !visible) throw invalido('No existe una solicitud con ese código.');
      if (!['aprobado', 'en_produccion'].includes(ticket.estado)) {
        throw conflicto('Solo se crean trabajos de solicitudes aprobadas o en producción.');
      }
    }

    await fijar(c, u, ticket ? `Creado desde la solicitud ${ticket.codigo}` : 'Trabajo creado');
    const nuevo = await T.crear(c, {
      ticketId: ticket?.id ?? null, plantillaId: plantilla.id, areaId: plantilla.area_id, tipoPiezaId: d.tipoPiezaId ?? null,
      titulo: d.titulo.trim(), descripcion: texto(d.descripcion), datos, responsablePersonaId: d.responsablePersonaId,
      prioridad: d.prioridad, fechaCompromiso: d.fechaCompromiso || null, usaIa: !!d.usaIa,
      confidencial: !!d.confidencial || !!ticket?.confidencial,
    });
    if (implicados.length) await T.fijarImplicados(c, nuevo.id, implicados);
    if (ticket?.estado === 'aprobado') {
      await fijar(c, u, `Se creó el trabajo ${nuevo.codigo}`);
      await Ticket.actualizar(c, ticket.id, {
        estado: 'en_produccion', asignado_persona_id: ticket.asignado_persona_id ?? d.responsablePersonaId,
      });
    }
    return { codigo: nuevo.codigo };
  });
}

export interface CambiosTrabajo {
  titulo?: string;
  descripcion?: string | null;
  tipoPiezaId?: number | null;
  datos?: Record<string, unknown>;
  responsablePersonaId?: number;
  prioridad?: 'baja' | 'normal' | 'alta' | 'urgente';
  fechaCompromiso?: string | null;
  usaIa?: boolean;
  confidencial?: boolean;
  implicados?: number[];
}

export async function editar(u: Usuario, codigo: string, d: CambiosTrabajo) {
  return bd().transaccion(async c => {
    const { t, participa } = await cargar(c, u, codigo, true);
    if (!puedeEditar(u, participa)) throw prohibido();
    if (CERRADOS.includes(t.estado) || t.estado === 'en_pausa') {
      throw conflicto(`No se puede editar un trabajo en estado "${ESTADOS[t.estado]}".`);
    }
    const dirige = u.permisos.includes('trabajo.reasignar') || t.responsable_persona_id === u.personaId;

    const cambios: Record<string, unknown> = {
      titulo: d.titulo?.trim(), descripcion: d.descripcion === undefined ? undefined : texto(d.descripcion),
      prioridad: d.prioridad, fecha_compromiso: d.fechaCompromiso === undefined ? undefined : d.fechaCompromiso || null,
      usa_ia: d.usaIa,
    };
    if (d.tipoPiezaId !== undefined || d.datos !== undefined) {
      const tipo = d.tipoPiezaId === undefined ? t.tipo_pieza_id : d.tipoPiezaId;
      cambios.tipo_pieza_id = tipo;
      cambios.datos = await limpiarDatos(c, tipo, d.datos ?? t.datos);
    }
    if (d.confidencial !== undefined && d.confidencial !== t.confidencial) {
      if (!dirige) throw prohibido('Solo el responsable o quien coordina puede cambiar la marca de confidencial.');
      if (!d.confidencial) {
        if (!u.permisos.includes('confidencial.ver')) {
          throw prohibido('Solo quien coordina con acceso a confidenciales puede quitar la marca de confidencial.');
        }
        if (t.ticket_id) {
          const tk = await c.query<{ confidencial: boolean }>('select confidencial from tic.ticket where id = $1', [t.ticket_id]);
          if (tk.rows[0]?.confidencial) {
            throw conflicto('No se puede quitar confidencial: la solicitud vinculada es confidencial.');
          }
        }
      }
      cambios.confidencial = d.confidencial;
    }
    const nuevoResponsable = d.responsablePersonaId !== undefined && d.responsablePersonaId !== t.responsable_persona_id
      ? d.responsablePersonaId : null;
    if (nuevoResponsable) {
      if (!dirige) throw prohibido('Solo el responsable o quien coordina puede reasignar el trabajo.');
      if (!(await Catalogo.esPersonaDeMarketing(c, nuevoResponsable))) throw invalido('El responsable debe ser una persona activa de Marketing.');
      cambios.responsable_persona_id = nuevoResponsable;
    }

    await fijar(c, u, null);
    await T.actualizar(c, t.id, cambios);
    if (cambios.confidencial === true) {
      await c.query('update ops.actividad set confidencial = true where trabajo_id = $1 and not confidencial', [t.id]);
    }
    if (nuevoResponsable) await T.reasignarEtapasAbiertas(c, t.id, t.responsable_persona_id, nuevoResponsable);
    if (d.implicados) {
      if (!dirige) throw prohibido('Solo el responsable o quien coordina puede modificar el equipo del trabajo.');
      const unicos = [...new Set(d.implicados)];
      if (unicos.length) {
        const activos = await Catalogo.personasActivas(c, unicos);
        if (activos.length !== unicos.length) throw invalido('Una de las personas implicadas no existe o está inactiva.');
      }
      await T.fijarImplicados(c, t.id, unicos.filter(p => p !== (nuevoResponsable ?? t.responsable_persona_id)));
    }
    return { codigo: t.codigo };
  });
}

export async function asignarEtapa(u: Usuario, codigo: string, etapaId: number, personaId: number) {
  return bd().transaccion(async c => {
    const { t } = await cargar(c, u, codigo, true);
    if (!u.permisos.includes('trabajo.reasignar') && !(u.permisos.includes('trabajo.editar') && t.responsable_persona_id === u.personaId)) {
      throw prohibido('Solo el responsable del trabajo o quien coordina puede asignar etapas.');
    }
    if (CERRADOS.includes(t.estado)) throw conflicto(`No se puede cambiar un trabajo en estado "${ESTADOS[t.estado]}".`);
    const etapa = (await T.etapas(c, t.id)).find(e => e.id === etapaId);
    if (!etapa) throw noEncontrado('La etapa no pertenece a este trabajo.');
    if (['aprobada', 'omitida', 'descartada'].includes(etapa.estado)) throw conflicto('Esa etapa ya está terminada.');
    if (!(await Catalogo.esPersonaDeMarketing(c, personaId))) throw invalido('El responsable debe ser una persona activa de Marketing.');
    await fijar(c, u, null);
    await T.actualizarEtapa(c, etapa.id, { responsable_persona_id: personaId });
    return { codigo: t.codigo };
  });
}

// ---------------------------------------------------------------------
// Detalle
// ---------------------------------------------------------------------
interface NivelBasico {
  tipo_aprobador: 'rol' | 'solicitante'; rol: string | null; rol_alterno: string | null; permite_registro_tercero: boolean;
}

/** Qué puede hacer la persona en un nivel: decidir (por rol, por ser solicitante o por delegación) o registrar por tercero. */
function capacidad(u: Usuario, n: NivelBasico, solicitantePersonaId: number | null, delegaciones: { id: number; titular: string; roles: string[] }[]) {
  const roles = [n.rol, n.rol_alterno].filter((r): r is string => !!r);
  const directa = roles.some(r => u.roles.includes(r))
    || (n.tipo_aprobador === 'solicitante' && !!solicitantePersonaId && solicitantePersonaId === u.personaId);
  const delegacion = directa ? null : delegaciones.find(d => d.roles.some(r => roles.includes(r))) ?? null;
  return { roles, directa, delegacion, tercero: n.permite_registro_tercero && u.permisos.includes('aprobacion.registrar_tercero') };
}

function accionesDisponibles(u: Usuario, t: T.TrabajoDetalle, edita: boolean) {
  const lista: Accion[] = [];
  if (edita && t.estado === 'pendiente') lista.push('iniciar');
  if (edita && ['pendiente', 'en_curso', 'por_corregir'].includes(t.estado)) lista.push('pausar');
  if (edita && t.estado === 'en_pausa') lista.push('reanudar');
  if (u.permisos.includes('trabajo.descartar') && !['publicado', 'entregado', 'descartado'].includes(t.estado)) lista.push('descartar');
  return lista;
}

export async function detalle(u: Usuario, codigo: string) {
  const db = bd();
  const { t, participa } = await cargar(db, u, codigo);
  const etapas = await T.etapas(db, t.id);
  const versiones = await T.versiones(db, t.id);
  const decisiones = await T.decisiones(db, t.id);
  const niveles = await T.niveles(db, t.plantilla_id);
  const edita = puedeEditar(u, participa);
  const archivos = await Archivo.deTrabajo(db, t.id);
  const evidencias = await Archivo.evidenciasDeTrabajo(db, t.id);

  let revision = null;
  const enviada = t.estado === 'en_revision' ? versiones.find(v => v.estado === 'enviada' && v.trabajo_etapa_id === t.etapa_actual_id) : null;
  if (enviada) {
    const etapa = etapas.find(e => e.id === enviada.trabajo_etapa_id)!;
    const nivel = niveles.find(n => n.plantilla_etapa_id === etapa.plantilla_etapa_id && n.nivel === enviada.nivel_pendiente);
    if (nivel) {
      const cap = capacidad(u, nivel, t.solicitante_persona_id, await T.delegacionesPiezas(db, u.personaId));
      revision = {
        versionId: enviada.id,
        etapaId: etapa.id,
        nivel,
        // Nadie se aprueba a sí mismo, salvo en los niveles que lo permiten (RN-07)
        puedeDecidir: (cap.directa || !!cap.delegacion) && (nivel.permite_autoaprobacion || enviada.autor_persona_id !== u.personaId),
        porDelegacionDe: cap.delegacion?.titular ?? null,
        puedeRegistrar: cap.tercero,
        // En un trabajo sin solicitud no hay solicitante: la conformidad la da quien tiene el rol alterno
        aprobadores: cap.tercero && (nivel.tipo_aprobador === 'rol' || !t.ticket_id)
          ? (await T.personasConRol(db, cap.roles)).filter(p => p.id !== u.personaId) : [],
        solicitante: nivel.tipo_aprobador === 'solicitante' ? t.solicitante_nombre : null,
      };
    }
  }

  return {
    ...t,
    estadoNombre: ESTADOS[t.estado],
    etapas: etapas.map(e => ({
      ...e,
      niveles: niveles.filter(n => n.plantilla_etapa_id === e.plantilla_etapa_id),
      versiones: versiones.filter(v => v.trabajo_etapa_id === e.id)
        .map(v => ({
          ...v,
          archivos: archivos.filter(a => a.etapa_version_id === v.id),
          decisiones: decisiones.filter(x => x.etapa_version_id === v.id)
            .map(x => ({ ...x, evidencia: evidencias.find(ev => ev.aprobacion_id === x.id) ?? null })),
        })),
    })),
    historial: await T.historial(db, t.id),
    comentarios: await T.comentarios(db, t.id),
    publicaciones: await T.publicaciones(db, t.id),
    participantes: await T.participantes(db, t.id),
    carpeta: archivos.length || evidencias.length ? await Archivos.carpetaParaElEquipo(db, t) : null,
    revision,
    permisos: {
      editar: edita && !CERRADOS.includes(t.estado) && t.estado !== 'en_pausa',
      dirigir: !CERRADOS.includes(t.estado) && (u.permisos.includes('trabajo.reasignar')
        || (u.permisos.includes('trabajo.editar') && t.responsable_persona_id === u.personaId)),
      publicar: u.permisos.includes('publicacion.registrar'),
      subir: u.permisos.includes('archivo.subir'),
      descargar: u.permisos.includes('archivo.descargar_original'),
      quitarArchivos: u.permisos.includes('archivo.eliminar'),
    },
    acciones: accionesDisponibles(u, t, edita),
  };
}

// ---------------------------------------------------------------------
// Avance del flujo
// ---------------------------------------------------------------------

/** Pone la etapa en trabajo y le abre una versión nueva (v1, o la siguiente si se rehace). */
async function abrirEtapa(c: Consulta, etapa: T.Etapa, origenAprobacionId: number | null) {
  await T.crearVersion(c, etapa.id, origenAprobacionId);
  await T.actualizarEtapa(c, etapa.id, {
    estado: origenAprobacionId ? 'por_corregir' : 'en_curso',
    iniciado_en: etapa.iniciado_en ? undefined : 'now',
    terminado_en: null,
  });
}

/**
 * Cuando ya no queda ningún trabajo abierto de una solicitud en producción y al menos uno terminó,
 * la solicitud pasa sola a "Por validar": falta la conformidad de quien la pidió (RF-17).
 * Si todos se descartaron no se mueve: Marketing decide si crea otro trabajo o cancela la solicitud.
 */
async function entregarSolicitud(c: Consulta, t: T.TrabajoDetalle) {
  if (!t.ticket_id) return null;
  const tk = await Ticket.estadoBloqueado(c, t.ticket_id);
  if (!tk || tk.estado !== 'en_produccion') return null;
  const { abiertos, terminados } = await T.resumenDeSolicitud(c, t.ticket_id);
  if (abiertos > 0 || terminados === 0) return null;
  await c.query(`select set_config('app.motivo', $1, true)`, [
    terminados > 1 ? `Terminaron sus ${terminados} trabajos: falta la conformidad del solicitante` : `Terminó el trabajo ${t.codigo}: falta la conformidad del solicitante`,
  ]);
  await Ticket.actualizar(c, t.ticket_id, { estado: 'por_validar' });
  return { codigo: tk.codigo, estado: 'por_validar' as const };
}

/** Tras terminar una etapa: abre la siguiente pendiente o cierra el trabajo (RN-02). */
async function avanzar(c: Consulta, t: T.TrabajoDetalle, etapas: T.Etapa[], terminada: T.Etapa, versionId: number, publicacion?: TipoPublicacion) {
  const cambios: Record<string, unknown> = {};
  const quedaProduccion = etapas.some(x => x.orden > terminada.orden && x.tipo === 'produccion' && x.estado !== 'omitida');
  if (terminada.tipo === 'produccion' && !quedaProduccion) cambios.version_final_id = versionId;

  const siguiente = etapas.find(x => x.orden > terminada.orden && x.estado === 'pendiente');
  if (siguiente) {
    await abrirEtapa(c, siguiente, null);
    await T.actualizar(c, t.id, { ...cambios, estado: 'en_curso', etapa_actual_id: siguiente.id });
    return 'en_curso' as const;
  }
  const estado = publicacion ? (publicacion === 'publicado' ? 'publicado' : 'entregado') : 'aprobado';
  await T.actualizar(c, t.id, { ...cambios, estado, cerrado_en: 'now' });
  await entregarSolicitud(c, t);
  return estado;
}

/** Si cambió la versión final, la carpeta FINAL de la NAS se pone al día (ya con el cambio confirmado). */
async function trasCambioDeFinal<R extends { codigo: string }>(antes: number | null, resultado: R) {
  const t = await T.buscarPorCodigo(bd(), resultado.codigo);
  if (t && t.version_final_id !== antes) Archivos.actualizarFinal(resultado.codigo);
  return resultado;
}

export type Accion = 'iniciar' | 'pausar' | 'reanudar' | 'descartar';

export async function ejecutarAccion(u: Usuario, codigo: string, accion: Accion, d: { motivo?: string | null; motivoId?: number | null }) {
  const finalAntes = { valor: null as number | null };
  const resultado = await bd().transaccion(async c => {
    const { t, participa } = await cargar(c, u, codigo, true);
    finalAntes.valor = t.version_final_id;
    const etapas = await T.etapas(c, t.id);
    const actual = etapas.find(e => e.id === t.etapa_actual_id) ?? etapas[0];
    const edita = puedeEditar(u, participa);
    if (!accionesDisponibles(u, t, edita).includes(accion)) {
      if (accion === 'descartar' ? !u.permisos.includes('trabajo.descartar') : !edita) throw prohibido();
      throw conflicto(`No se puede hacer esto con un trabajo en estado "${ESTADOS[t.estado]}".`);
    }

    switch (accion) {
      case 'iniciar':
        if (!actual) throw conflicto('El flujo de este trabajo no tiene etapas.');
        await fijar(c, u, 'Inicio del trabajo');
        await abrirEtapa(c, actual, null);
        await T.actualizar(c, t.id, { estado: 'en_curso', fecha_inicio: hoy(), etapa_actual_id: actual.id });
        return { codigo: t.codigo, estado: 'en_curso' };
      case 'pausar':
        await fijar(c, u, texto(d.motivo) ?? 'Trabajo en pausa');
        await T.actualizar(c, t.id, { estado: 'en_pausa' });
        return { codigo: t.codigo, estado: 'en_pausa' };
      case 'reanudar': {
        const estado = actual?.estado === 'en_curso' ? 'en_curso' : actual?.estado === 'por_corregir' ? 'por_corregir' : 'pendiente';
        await fijar(c, u, 'Se reanuda el trabajo');
        await T.actualizar(c, t.id, { estado });
        return { codigo: t.codigo, estado };
      }
      case 'descartar': {
        const motivo = d.motivoId ? (await Catalogo.motivos(c)).find(m => m.id === d.motivoId && m.tipo === 'descarte') : null;
        const detalle = texto(d.motivo);
        if (d.motivoId && !motivo) throw invalido('El motivo de descarte no es válido.');
        if (!motivo && (!detalle || detalle.length < 3)) throw invalido('Indique por qué se descarta el trabajo.');
        await fijar(c, u, ['Descartado', motivo?.nombre, detalle].filter(Boolean).join(': '));
        if (actual && !['aprobada', 'omitida'].includes(actual.estado)) {
          const abierta = (await T.versiones(c, t.id)).find(v => v.trabajo_etapa_id === actual.id && ['borrador', 'enviada'].includes(v.estado));
          if (abierta) await T.actualizarVersion(c, abierta.id, { estado: 'anulada', nivel_pendiente: null, cerrada_en: 'now' });
          await T.actualizarEtapa(c, actual.id, { estado: 'descartada', terminado_en: 'now' });
        }
        await T.actualizar(c, t.id, {
          estado: 'descartado', descarte_motivo_id: motivo?.id ?? null, descarte_detalle: detalle,
          descartado_en: 'now', descartado_por: u.id, cerrado_en: 'now', version_final_id: null,
        });
        // Si era el último abierto y otro trabajo de la solicitud sí terminó, la solicitud queda por validar
        await entregarSolicitud(c, t);
        return { codigo: t.codigo, estado: 'descartado' };
      }
    }
  });
  return accion === 'descartar' ? trasCambioDeFinal(finalAntes.valor, resultado) : resultado;
}

/** Guarda el borrador de la versión en curso: texto (guion), enlace y notas para quien revisa. */
export async function guardarVersion(
  u: Usuario, codigo: string, versionId: number,
  d: { contenidoTexto?: string | null; enlaceExterno?: string | null; notas?: string | null },
) {
  return bd().transaccion(async c => {
    const { t, participa } = await cargar(c, u, codigo, true);
    if (!puedeEditar(u, participa)) throw prohibido();
    if (!['en_curso', 'por_corregir'].includes(t.estado)) throw conflicto(`No se puede editar con el trabajo en estado "${ESTADOS[t.estado]}".`);
    const v = (await T.versiones(c, t.id)).find(x => x.id === versionId);
    if (!v) throw noEncontrado('La versión no pertenece a este trabajo.');
    if (v.estado !== 'borrador') throw conflicto('Esta versión ya se envió y no se puede cambiar. Si hay correcciones, se abrirá una versión nueva.');
    await fijar(c, u, null);
    await T.actualizarVersion(c, v.id, {
      contenido_texto: d.contenidoTexto === undefined ? undefined : d.contenidoTexto || null,
      enlace_externo: d.enlaceExterno === undefined ? undefined : texto(d.enlaceExterno),
      notas: d.notas === undefined ? undefined : texto(d.notas),
    });
    return { versionId: v.id };
  });
}

export interface DatosPublicacion {
  tipo: TipoPublicacion;
  canalId: number;
  fecha: string;
  enlace?: string | null;
  cantidad?: number | null;
  sedeId?: number | null;
  notas?: string | null;
}

/**
 * Termina la etapa en curso. Si tiene niveles de aprobación, la versión se envía a revisión;
 * si no, la etapa se da por terminada y el trabajo avanza solo (RN-02).
 */
export async function terminarEtapa(u: Usuario, codigo: string, etapaId: number, d: { publicacion?: DatosPublicacion }) {
  const finalAntes = { valor: null as number | null };
  const resultado = await bd().transaccion(async c => {
    const { t, participa } = await cargar(c, u, codigo, true);
    finalAntes.valor = t.version_final_id;
    if (!puedeEditar(u, participa)) throw prohibido();
    if (!['en_curso', 'por_corregir'].includes(t.estado)) throw conflicto(`No se puede avanzar con el trabajo en estado "${ESTADOS[t.estado]}".`);
    const etapas = await T.etapas(c, t.id);
    const e = etapas.find(x => x.id === etapaId);
    if (!e || e.id !== t.etapa_actual_id || !['en_curso', 'por_corregir'].includes(e.estado)) {
      throw conflicto('Esa no es la etapa en curso del trabajo.');
    }
    const v = (await T.versiones(c, t.id)).filter(x => x.trabajo_etapa_id === e.id).at(-1);
    if (!v || v.estado !== 'borrador') throw conflicto('La etapa no tiene una versión en borrador.');

    if (e.tipo === 'produccion') {
      const tieneTexto = (v.contenido_texto?.trim().length ?? 0) >= 10;
      const tieneArchivo = (await Archivo.contarDeVersion(c, v.id)) > 0;
      if (e.requiere_archivo && !tieneArchivo && !v.enlace_externo) {
        throw invalido('Suba el archivo (arrástrelo a la etapa) o agregue un enlace antes de terminar.');
      }
      if (!tieneTexto && !tieneArchivo && !v.enlace_externo) {
        throw invalido(e.permite_texto ? 'Escriba el contenido, suba un archivo o agregue un enlace antes de terminar la etapa.' : 'Suba el entregable o agregue un enlace antes de terminar la etapa.');
      }
    }

    const niveles = (await T.niveles(c, t.plantilla_id)).filter(n => n.plantilla_etapa_id === e.plantilla_etapa_id);
    if (niveles.length && e.tipo !== 'publicacion') {
      await fijar(c, u, `${e.nombre} v${v.numero} enviada a revisión (${niveles[0].nombre})`);
      await T.actualizarVersion(c, v.id, { estado: 'enviada', nivel_pendiente: niveles[0].nivel, enviada_en: 'now', enviada_por: u.id });
      await T.actualizarEtapa(c, e.id, { estado: 'en_revision' });
      await T.actualizar(c, t.id, { estado: 'en_revision' });
      return { codigo: t.codigo, estado: 'en_revision', enRevision: true };
    }

    let tipoPublicacion: TipoPublicacion | undefined;
    if (e.tipo === 'publicacion') {
      const p = d.publicacion;
      if (!u.permisos.includes('publicacion.registrar')) throw prohibido('No tiene permiso para registrar publicaciones.');
      if (!p) throw invalido('Indique dónde y cuándo se publicó o entregó.');
      if (p.fecha > hoy()) throw invalido('La fecha no puede ser futura: registre la publicación cuando ya ocurrió.');
      if (!(await Catalogo.canales(c)).some(x => x.id === p.canalId)) throw invalido('Elija el canal.');
      if (p.sedeId && !(await Catalogo.sedeActiva(c, p.sedeId))) throw invalido('La sede indicada no existe o está inactiva.');
      tipoPublicacion = p.tipo;
      await fijar(c, u, `${TIPOS_PUBLICACION[tipoPublicacion]}: ${e.nombre}`);
      await T.registrarPublicacion(c, {
        trabajoId: t.id, versionId: t.version_final_id, canalId: p.canalId, tipo: p.tipo, fecha: p.fecha,
        enlace: texto(p.enlace), cantidad: p.cantidad ?? null, sedeId: p.sedeId ?? null, notas: texto(p.notas),
      });
    } else {
      await fijar(c, u, `${e.nombre} terminada`);
    }

    await T.actualizarVersion(c, v.id, { estado: 'aprobada', enviada_en: 'now', enviada_por: u.id, cerrada_en: 'now' });
    await T.actualizarEtapa(c, e.id, { estado: 'aprobada', terminado_en: 'now' });
    const estado = await avanzar(c, t, etapas, e, v.id, tipoPublicacion);
    return { codigo: t.codigo, estado, enRevision: false };
  });
  return trasCambioDeFinal(finalAntes.valor, resultado);
}

/** Salta una etapa marcada como opcional en la plantilla. */
export async function omitirEtapa(u: Usuario, codigo: string, etapaId: number, motivo: string | null) {
  const finalAntes = { valor: null as number | null };
  const resultado = await bd().transaccion(async c => {
    const { t, participa } = await cargar(c, u, codigo, true);
    finalAntes.valor = t.version_final_id;
    if (!puedeEditar(u, participa)) throw prohibido();
    if (!['en_curso', 'por_corregir'].includes(t.estado)) throw conflicto(`No se puede avanzar con el trabajo en estado "${ESTADOS[t.estado]}".`);
    const etapas = await T.etapas(c, t.id);
    const e = etapas.find(x => x.id === etapaId);
    if (!e || e.id !== t.etapa_actual_id) throw conflicto('Esa no es la etapa en curso del trabajo.');
    if (!e.opcional) throw conflicto('Esta etapa es obligatoria en el flujo.');
    const todasVersiones = await T.versiones(c, t.id);
    const v = todasVersiones.filter(x => x.trabajo_etapa_id === e.id).at(-1);
    await fijar(c, u, [`${e.nombre} omitida`, texto(motivo)].filter(Boolean).join(': '));
    if (v?.estado === 'borrador') await T.actualizarVersion(c, v.id, { estado: 'anulada', cerrada_en: 'now' });
    await T.actualizarEtapa(c, e.id, { estado: 'omitida', terminado_en: 'now' });

    // Si se omite la última etapa de producción pendiente, la versión final pasa a ser la última aprobada previa
    const quedaProduccion = etapas.some(x => x.orden > e.orden && x.tipo === 'produccion' && x.estado !== 'omitida');
    if (e.tipo === 'produccion' && !quedaProduccion && !t.version_final_id) {
      const previa = [...etapas].reverse().find(x => x.orden < e.orden && x.tipo === 'produccion' && x.estado === 'aprobada');
      const vFinal = previa ? todasVersiones.filter(x => x.trabajo_etapa_id === previa.id && x.estado === 'aprobada').at(-1) : null;
      if (vFinal) await T.actualizar(c, t.id, { version_final_id: vFinal.id });
    }
    const estado = await avanzar(c, t, etapas, { ...e, tipo: 'registro' }, v?.id ?? 0);
    return { codigo: t.codigo, estado };
  });
  return trasCambioDeFinal(finalAntes.valor, resultado);
}

// ---------------------------------------------------------------------
// Revisión y aprobación
// ---------------------------------------------------------------------
export interface DatosDecision {
  decision: 'aprobado' | 'observado' | 'rechazado';
  /** Nivel que la persona tenía en pantalla al decidir. */
  nivel?: number | null;
  motivoId?: number | null;
  comentario?: string | null;
  /** Desde qué etapa se rehace (por defecto, la misma que se revisa). */
  etapaRetornoId?: number | null;
  /** Con canal: la decisión es de otra persona y aquí solo se registra (RN-06). */
  canal?: CanalDecision | null;
  enNombreDePersonaId?: number | null;
  /** Captura o audio que respalda la decisión de otra persona (solo con canal). */
  evidenciaUuid?: string | null;
}

const VERBO = { aprobado: 'aprobado', observado: 'observado, se corrige', rechazado: 'rechazado, se rehace' } as const;

export async function decidir(u: Usuario, codigo: string, versionId: number, d: DatosDecision) {
  const finalAntes = { valor: null as number | null };
  const resultado = await bd().transaccion(async c => {
    const { t } = await cargar(c, u, codigo, true);
    finalAntes.valor = t.version_final_id;
    if (t.estado !== 'en_revision') throw conflicto('Este trabajo no está en revisión.');
    const etapas = await T.etapas(c, t.id);
    const v = (await T.versiones(c, t.id)).find(x => x.id === versionId);
    if (!v || v.estado !== 'enviada') throw conflicto('Esta versión ya no espera una decisión.');
    if (d.nivel && d.nivel !== v.nivel_pendiente) {
      throw conflicto('Ese nivel ya fue decidido. Actualice la página para ver en qué quedó.');
    }
    const e = etapas.find(x => x.id === v.trabajo_etapa_id)!;
    const niveles = (await T.niveles(c, t.plantilla_id)).filter(n => n.plantilla_etapa_id === e.plantilla_etapa_id);
    const n = niveles.find(x => x.nivel === v.nivel_pendiente);
    if (!n) throw conflicto('La versión no tiene un nivel de aprobación pendiente.');
    const cap = capacidad(u, n, t.solicitante_persona_id, await T.delegacionesPiezas(c, u.personaId));
    await fijar(c, u, null);

    // Quién decide: la persona misma, o un tercero en cuyo nombre se registra
    let aprobador: number;
    let canal = 'sistema';
    let delegacionId: number | null = null;
    let nota = '';
    if (d.canal) {
      if (!cap.tercero) {
        throw prohibido(n.permite_registro_tercero
          ? 'No tiene permiso para registrar decisiones de otra persona.'
          : `El nivel "${n.nombre}" exige que el aprobador decida en el sistema.`);
      }
      let persona: number | null = d.enNombreDePersonaId ?? null;
      if (n.tipo_aprobador === 'rol') {
        if (!persona || !(await T.personasConRol(c, cap.roles)).some(p => p.id === persona)) throw invalido('Indique quién tomó la decisión.');
      } else if (persona) {
        // Con solicitud, la conformidad es del solicitante (si ya existe, debe coincidir); sin ella, de quien tiene el rol alterno del nivel
        const valida = t.ticket_id
          ? (t.solicitante_persona_id ? persona === t.solicitante_persona_id : await Catalogo.personaActiva(c, persona))
          : (await T.personasConRol(c, cap.roles)).some(p => p.id === persona);
        if (!valida) throw invalido(t.ticket_id ? 'La persona indicada no corresponde al solicitante.' : 'Indique quién dio la conformidad.');
      } else {
        persona = t.ticket_id ? await T.personaDelSolicitante(c, t.ticket_id) : null;
        if (!persona) throw invalido('Indique quién dio la conformidad.');
      }
      if (persona === u.personaId) throw invalido('Si la decisión es suya, no indique un canal.');
      aprobador = persona;
      canal = d.canal;
      nota = ` (registrado por tercero, comunicado ${CANALES_DECISION[d.canal]})`;
    } else {
      if (!cap.directa && !cap.delegacion) throw prohibido('No le corresponde decidir en este nivel.');
      aprobador = u.personaId;
      delegacionId = cap.delegacion?.id ?? null;
      if (cap.delegacion) nota = ` (por delegación de ${cap.delegacion.titular})`;
    }
    if (!n.permite_autoaprobacion && v.autor_persona_id === aprobador) {
      throw new ErrorApp(409, `Nadie aprueba su propio trabajo en el nivel "${n.nombre}".`, 'regla');
    }

    const comentario = texto(d.comentario);
    let motivoId: number | null = null;
    let retorno = e;
    if (d.decision !== 'aprobado') {
      if (d.motivoId) {
        if (!(await Catalogo.motivos(c)).some(m => m.id === d.motivoId && m.tipo !== 'descarte')) throw invalido('El motivo no es válido.');
        motivoId = d.motivoId;
      }
      if (!motivoId && (!comentario || comentario.length < 3)) throw invalido('Indique el motivo o escriba qué hay que corregir.');
      if (d.etapaRetornoId && d.etapaRetornoId !== e.id) {
        const r = etapas.find(x => x.id === d.etapaRetornoId);
        if (!r || r.orden > e.orden || r.estado === 'omitida') throw invalido('La etapa elegida para rehacer no es válida.');
        retorno = r;
      }
    }

    if (d.evidenciaUuid && !d.canal) throw invalido('La evidencia solo se adjunta al registrar la decisión de otra persona.');
    const evidenciaId = d.evidenciaUuid ? await Archivos.evidenciaParaDecision(c, u, d.evidenciaUuid, t.codigo, v.id) : null;
    const aprobacionId = await T.registrarDecision(c, {
      versionId: v.id, nivelId: n.id, decision: d.decision, etapaRetornoId: d.decision === 'aprobado' ? null : retorno.id,
      motivoId, comentario, aprobadorPersonaId: aprobador, canal, delegacionId, evidenciaArchivoId: evidenciaId,
    });
    await fijar(c, u, `${e.nombre} v${v.numero} · ${n.nombre}: ${VERBO[d.decision]}${nota}${comentario ? `. ${comentario}` : ''}`);

    if (d.decision === 'aprobado') {
      const siguienteNivel = niveles.find(x => x.nivel > n.nivel);
      if (siguienteNivel) {
        await T.actualizarVersion(c, v.id, { nivel_pendiente: siguienteNivel.nivel });
        return { codigo: t.codigo, estado: 'en_revision', siguienteNivel: siguienteNivel.nombre };
      }
      await T.actualizarVersion(c, v.id, { estado: 'aprobada', nivel_pendiente: null, cerrada_en: 'now' });
      await T.actualizarEtapa(c, e.id, { estado: 'aprobada', terminado_en: 'now' });
      return { codigo: t.codigo, estado: await avanzar(c, t, etapas, e, v.id) };
    }

    // Observado o rechazado: la versión se cierra y se abre una nueva en la etapa desde la que se rehace (RN-04)
    await T.actualizarVersion(c, v.id, {
      estado: d.decision === 'observado' ? 'observada' : 'rechazada', nivel_pendiente: null, cerrada_en: 'now',
    });
    for (const x of etapas.filter(x => x.orden > retorno.orden && x.orden <= e.orden && x.estado !== 'omitida')) {
      await T.actualizarEtapa(c, x.id, { estado: 'pendiente', ciclos: '+1', terminado_en: null });
    }
    await abrirEtapa(c, retorno, aprobacionId);
    await T.actualizarEtapa(c, retorno.id, { ciclos: '+1' });
    await T.actualizar(c, t.id, { estado: 'por_corregir', etapa_actual_id: retorno.id, version_final_id: null });
    return { codigo: t.codigo, estado: 'por_corregir', etapaRetorno: retorno.nombre };
  });
  return trasCambioDeFinal(finalAntes.valor, resultado);
}

/** Lo que espera una decisión: lo que la persona puede decidir y lo que puede registrar en nombre de otra. */
export async function pendientes(u: Usuario) {
  const db = bd();
  const verConfidenciales = u.permisos.includes('confidencial.ver');
  const filas = await T.pendientesDeDecision(db, { verConfidenciales, personaId: u.personaId });
  if (!filas.length) return [];
  const delegaciones = await T.delegacionesPiezas(db, u.personaId);
  const archivos = await Archivo.deVersiones(db, filas.map(f => f.version_id));
  const salida: (T.Pendiente & { modo: 'decidir' | 'registrar'; porDelegacionDe: string | null; archivos: Archivo.ArchivoVista[] })[] = [];
  for (const f of filas) {
    const cap = capacidad(u, f, f.solicitante_persona_id, delegaciones);
    const propio = !f.permite_autoaprobacion && f.autor_persona_id === u.personaId;
    const adjuntos = archivos.filter(a => a.etapa_version_id === f.version_id);
    if ((cap.directa || cap.delegacion) && !propio) salida.push({ ...f, modo: 'decidir', porDelegacionDe: cap.delegacion?.titular ?? null, archivos: adjuntos });
    else if (cap.tercero) salida.push({ ...f, modo: 'registrar', porDelegacionDe: null, archivos: adjuntos });
  }
  return salida;
}

// ---------------------------------------------------------------------
// Comentarios
// ---------------------------------------------------------------------
export async function comentar(u: Usuario, codigo: string, cuerpo: string) {
  return bd().transaccion(async c => {
    const { t } = await cargar(c, u, codigo);
    const mencionados = [...cuerpo.matchAll(/@([a-z0-9._-]{3,40})/gi)].map(m => m[1]);
    await fijar(c, u, null);
    return { id: await T.comentar(c, t.id, u.personaId, cuerpo.trim(), [...new Set(mencionados)]) };
  });
}
