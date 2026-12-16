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

export const GRUPOS_PIEZA: Record<string, string> = {
  digital: 'Digital', impreso: 'Impreso', presentacion: 'Presentación', formato_area: 'Formatos para áreas', video: 'Video',
};

const fechaHora = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' });

export const verFechaHora = (v: string | null) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : fechaHora.format(d);
};
/** Fechas sin hora (AAAA-MM-DD) sin corrimiento por zona horaria. */
export const verFecha = (v: string | null) => {
  if (!v) return '—';
  const d = new Date(`${v.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '—' : fecha.format(d);
};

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

export const ALCANCES_DELEGACION: Record<string, string> = {
  todo: 'Todo', tickets: 'Solo solicitudes', piezas: 'Solo piezas',
};

/** Hoy en formato AAAA-MM-DD (hora local). */
export const hoyISO = () => new Date().toLocaleDateString('en-CA');

/** Copia texto al portapapeles funcionando también en red interna HTTP (sin HTTPS). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch { /* cae al método compatible con HTTP interno */ }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function leerLocal(clave: string): string | null {
  try { return localStorage.getItem(clave); } catch { return null; }
}

export function guardarLocal(clave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch { /* modo privado o cuota llena */ }
}
