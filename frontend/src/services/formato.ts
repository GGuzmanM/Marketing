export const ESTADOS: Record<string, string> = {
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

export const PRIORIDADES: Record<string, string> = {
  baja: 'Baja', normal: 'Normal', alta: 'Alta', urgente: 'Urgente',
};

const fechaHora = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' });

export const verFechaHora = (v: string | null) => (v ? fechaHora.format(new Date(v)) : '—');
/** Fechas sin hora (AAAA-MM-DD) sin corrimiento por zona horaria. */
export const verFecha = (v: string | null) => (v ? fecha.format(new Date(`${v.slice(0, 10)}T12:00:00`)) : '—');

export const ESTADOS_TRABAJO: Record<string, string> = {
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

export const ESTADOS_ETAPA: Record<string, string> = {
  pendiente: 'Pendiente', en_curso: 'En curso', en_revision: 'En revisión', por_corregir: 'Por corregir',
  aprobada: 'Terminada', omitida: 'Omitida', descartada: 'Descartada',
};

export const ESTADOS_VERSION: Record<string, string> = {
  borrador: 'En trabajo', enviada: 'En revisión', aprobada: 'Aprobada', observada: 'Observada', rechazada: 'Rechazada', anulada: 'Anulada',
};

/** Cómo comunicó su decisión quien aprueba cuando otra persona la registró. */
export const CANALES_DECISION: Record<string, string> = {
  whatsapp: 'por WhatsApp', verbal: 'de palabra', llamada: 'por llamada', correo: 'por correo', reunion: 'en una reunión',
};

export const DECISIONES: Record<string, string> = { aprobado: 'Aprobó', observado: 'Observó', rechazado: 'Rechazó' };

/** Hoy en formato AAAA-MM-DD (hora local). */
export const hoyISO = () => new Date().toLocaleDateString('en-CA');
