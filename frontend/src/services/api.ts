/** Error que devuelve el servidor, con mensaje listo para mostrar. */
export class ErrorApi extends Error {
  constructor(public status: number, mensaje: string, public codigo?: string, public campos?: { campo: string; mensaje: string }[]) {
    super(mensaje);
  }
}

let alExpirarSesion: (() => void) | null = null;
export function registrarAlExpirarSesion(fn: (() => void) | null) { alExpirarSesion = fn; }

const cacheLectura = new Map<string, { datos: unknown; expira: number }>();
export function invalidarCacheApi(prefijo?: string) {
  if (!prefijo) { cacheLectura.clear(); return; }
  for (const k of cacheLectura.keys()) {
    if (k.startsWith(prefijo)) cacheLectura.delete(k);
  }
}

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown, signal?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      signal,
      headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ErrorApi(0, 'No hay conexión con el sistema. Revise la red e intente de nuevo.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !ruta.startsWith('/auth/login') && !ruta.startsWith('/auth/yo') && !ruta.startsWith('/publico/')) {
      alExpirarSesion?.();
    }
    throw new ErrorApi(r.status, datos.mensaje ?? 'Ocurrió un error.', datos.error, datos.campos);
  }
  return datos as T;
}

export const api = {
  get: <T>(ruta: string, signal?: AbortSignal) => pedir<T>('GET', ruta, undefined, signal),
  getCacheado: async <T>(ruta: string, ttlMs = 120_000, signal?: AbortSignal): Promise<T> => {
    const guardado = cacheLectura.get(ruta);
    if (guardado && guardado.expira > Date.now()) return guardado.datos as T;
    const datos = await pedir<T>('GET', ruta, undefined, signal);
    cacheLectura.set(ruta, { datos, expira: Date.now() + ttlMs });
    return datos;
  },
  post: <T>(ruta: string, cuerpo?: unknown, signal?: AbortSignal) => pedir<T>('POST', ruta, cuerpo ?? {}, signal),
  put: <T>(ruta: string, cuerpo?: unknown, signal?: AbortSignal) => pedir<T>('PUT', ruta, cuerpo ?? {}, signal),
  borrar: <T>(ruta: string, signal?: AbortSignal) => pedir<T>('DELETE', ruta, undefined, signal),
};

export const esAborto = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

// ---- Tipos compartidos con el servidor ----
export interface Usuario {
  id: number;
  persona_id: number;
  usuario: string;
  nombres: string;
  apellidos: string;
  area: string | null;
  debe_cambiar_contrasena: boolean;
  roles: string[];
  permisos: string[];
}

export interface Item { id: number; codigo: string; nombre: string }
export interface Catalogos {
  areas: (Item & { es_marketing: boolean })[];
  sedes: (Item & { tipo: string })[];
  tiposPieza: (Item & { grupo: string; area: string })[];
  /** Solo en los catálogos internos (con sesión). */
  responsables?: { id: number; nombre: string; area: string }[];
}

export interface TicketResumen {
  id: number;
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  origen: string;
  solicitante_nombre: string;
  area: string;
  sede: string | null;
  tipo_pieza: string | null;
  area_destino: string | null;
  asignado: string | null;
  fecha_deseada: string | null;
  plazo_acordado: string | null;
  confidencial: boolean;
  creado_en: string;
}

export interface TicketDetalle extends TicketResumen {
  descripcion: string;
  solicitante_contacto: string | null;
  motivo_urgencia: string | null;
  asignado_persona_id: number | null;
  area_destino_id: number | null;
  resultado_cierre: string | null;
  cerrado_en: string | null;
  duplicado_de: string | null;
  archivos: ArchivoVista[];
  puedeAdjuntar: boolean;
  acciones: string[];
  historial: { estado_anterior: string | null; estado_nuevo: string; ocurrido_en: string; usuario: string | null; motivo: string | null }[];
}

// ---- Archivos ----
export interface ArchivoVista {
  uuid: string;
  nombre: string;
  extension: string;
  tamano_bytes: number;
  ancho_px?: number | null;
  alto_px?: number | null;
  tiene_miniatura: boolean;
  subido_por?: string | null;
  subido_por_usuario_id?: number | null;
  creado_en?: string;
}

/** A qué se adjunta lo que se sube. La carpeta y el nombre en la NAS los pone el sistema. */
export type DestinoArchivo =
  | { tipo: 'version'; trabajo: string; versionId: number }
  | { tipo: 'evidencia'; trabajo: string; versionId: number }
  | { tipo: 'ticket'; ticket: string };

export interface EstadoAlmacen {
  disponible: boolean;
  motivo: string | null;
  codigoError: string | null;
  libreBytes: number | null;
  totalBytes: number | null;
  almacen: string;
  rutaServidor: string;
  rutaEquipo: string;
  enNas: boolean;
  revisadoEn: string;
}

// ---- Actividades ----
export interface ActividadVista {
  id: number;
  titulo: string;
  descripcion: string | null;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  duracion_min: number | null;
  estado: 'programada' | 'realizada' | 'cancelada';
  confidencial: boolean;
  tipo_actividad_id: number;
  tipo_codigo: string;
  tipo: string;
  color: string | null;
  responsable_persona_id: number;
  responsable: string;
  sede_id: number | null;
  sede: string | null;
  lugar_id: number | null;
  lugar: string | null;
  lugar_texto: string | null;
  otras_personas: string | null;
  motivo_cancelacion: string | null;
  trabajo_codigo: string | null;
  trabajo_titulo: string | null;
  participantes: { persona_id: number; nombre: string }[];
  puedeEditar: boolean;
}

export interface SemanaActividades {
  desde: string;
  hasta: string;
  actividades: ActividadVista[];
  /** Horas por persona: cuentan para quien la llevó y para quienes participaron */
  horas: { persona_id: number; nombre: string; realizadas_min: number; programadas_min: number; actividades: number }[];
  puedeRegistrar: boolean;
  puedeRegistrarPorOtro: boolean;
}

export interface OpcionesActividad {
  tipos: { id: number; codigo: string; nombre: string; requiere_lugar: boolean; color: string | null }[];
  lugares: { id: number; nombre: string; distrito: string | null }[];
}

// ---- Trabajos y flujos ----
export interface NivelAprobacion {
  id: number;
  plantilla_etapa_id: number;
  nivel: number;
  nombre: string;
  tipo_aprobador: 'rol' | 'solicitante';
  rol: string | null;
  rol_nombre: string | null;
  rol_alterno: string | null;
  rol_alterno_nombre: string | null;
  permite_autoaprobacion: boolean;
  permite_registro_tercero: boolean;
}

export interface CampoPieza { clave: string; etiqueta: string; tipo: 'texto' | 'numero' | 'opcion'; opciones?: string[]; ayuda?: string }

export interface PlantillaFlujo {
  id: number;
  codigo: string;
  nombre: string;
  area: string;
  grupos_pieza: string[];
  descripcion: string | null;
  etapas: { id: number; orden: number; codigo: string; nombre: string; tipo: string; opcional: boolean; niveles: NivelAprobacion[] }[];
}

export interface OpcionesTrabajo {
  plantillas: PlantillaFlujo[];
  camposPorGrupo: Record<string, CampoPieza[]>;
  motivos: { id: number; tipo: 'correccion' | 'rechazo' | 'descarte'; nombre: string }[];
  canales: { id: number; nombre: string; tipo: string }[];
  estados: Record<string, string>;
  canalesDecision: Record<string, string>;
  tiposPublicacion: Record<string, string>;
}

export interface TrabajoResumen {
  id: number;
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  area: string;
  plantilla: string;
  tipo_pieza: string | null;
  responsable_persona_id: number;
  responsable: string;
  /** Quienes participan además del responsable */
  equipo: string[];
  fecha_compromiso: string | null;
  confidencial: boolean;
  usa_ia: boolean;
  ticket_codigo: string | null;
  etapa_actual: string | null;
  etapa_orden: number | null;
  etapas_total: number;
  creado_en: string;
  actualizado_en: string;
}

export interface DecisionVersion {
  id: number;
  nivel: number;
  nivel_nombre: string | null;
  decision: 'aprobado' | 'observado' | 'rechazado';
  motivo: string | null;
  comentario: string | null;
  aprobador: string;
  registrado_por: string | null;
  registrado_por_tercero: boolean;
  canal: string;
  por_delegacion_de: string | null;
  etapa_retorno: string | null;
  decidido_en: string;
  /** Captura o audio que respalda una decisión registrada por otra persona */
  evidencia: ArchivoVista | null;
}

export interface VersionEtapa {
  id: number;
  numero: number;
  estado: string;
  nivel_pendiente: number | null;
  contenido_texto: string | null;
  enlace_externo: string | null;
  notas: string | null;
  enviada_en: string | null;
  cerrada_en: string | null;
  autor: string | null;
  creado_en: string;
  actualizado_en: string;
  archivos: ArchivoVista[];
  decisiones: DecisionVersion[];
}

export interface EtapaTrabajo {
  id: number;
  orden: number;
  codigo: string;
  nombre: string;
  tipo: 'produccion' | 'registro' | 'publicacion';
  estado: string;
  requiere_archivo: boolean;
  permite_texto: boolean;
  permite_enlace: boolean;
  opcional: boolean;
  responsable_persona_id: number | null;
  responsable: string | null;
  iniciado_en: string | null;
  terminado_en: string | null;
  ciclos: number;
  niveles: NivelAprobacion[];
  versiones: VersionEtapa[];
}

export interface RevisionPendiente {
  versionId: number;
  etapaId: number;
  nivel: NivelAprobacion;
  puedeDecidir: boolean;
  porDelegacionDe: string | null;
  puedeRegistrar: boolean;
  aprobadores: { id: number; nombre: string }[];
  solicitante: string | null;
}

export interface TrabajoDetalle extends TrabajoResumen {
  estadoNombre: string;
  descripcion: string | null;
  datos: Record<string, string>;
  plantilla_id: number;
  tipo_pieza_id: number | null;
  tipo_pieza_grupo: string | null;
  ticket_titulo: string | null;
  /** Estado de la solicitud que originó el trabajo */
  ticket_estado: string | null;
  solicitante_nombre: string | null;
  fecha_inicio: string | null;
  cerrado_en: string | null;
  etapa_actual_id: number | null;
  version_final_id: number | null;
  descarte_motivo: string | null;
  descarte_detalle: string | null;
  etapas: EtapaTrabajo[];
  historial: { estado_anterior: string | null; estado_nuevo: string; ocurrido_en: string; usuario: string | null; motivo: string | null }[];
  comentarios: { id: number; cuerpo: string; autor: string; creado_en: string; menciones: string[] }[];
  publicaciones: { id: number; tipo: string; canal: string; publicado_en: string; enlace: string | null; cantidad: number | null; sede: string | null; notas: string | null; registrado_por: string | null }[];
  participantes: { persona_id: number; nombre: string; rol: string }[];
  revision: RevisionPendiente | null;
  /** Carpeta del trabajo en la NAS (null si todavía no tiene archivos) */
  carpeta: string | null;
  permisos: { editar: boolean; dirigir: boolean; publicar: boolean; subir: boolean; descargar: boolean; quitarArchivos: boolean };
  acciones: string[];
}

export interface PendienteDecision {
  version_id: number;
  nivel_pendiente: number | null;
  numero: number;
  enviada_en: string | null;
  enlace_externo: string | null;
  extracto: string | null;
  notas: string | null;
  etapa: string;
  codigo: string;
  titulo: string;
  prioridad: string;
  confidencial: boolean;
  area: string;
  fecha_compromiso: string | null;
  nivel_nombre: string;
  autor: string | null;
  solicitante_nombre: string | null;
  modo: 'decidir' | 'registrar';
  porDelegacionDe: string | null;
  archivos: ArchivoVista[];
}

export interface ResumenTrabajos { enCurso: number; enRevision: number; porCorregir: number; mios: number; porDecidir: number }

/** Mensaje para mostrar: si el servidor señaló un campo, ese detalle es más útil que el aviso general. */
export const mensajeDe = (err: unknown) => {
  const e = err as ErrorApi;
  return e.campos?.[0]?.mensaje ?? e.message ?? 'Ocurrió un error.';
};
