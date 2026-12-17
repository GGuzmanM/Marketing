import { api, ErrorApi, type ArchivoVista, type DestinoArchivo } from './api';

export interface ArchivoSubido extends ArchivoVista {
  /** El mismo contenido ya está guardado en otro lado */
  duplicadoDe: { nombre: string; trabajo: string | null; ticket: string | null } | null;
}

const esperar = (ms: number, senal: AbortSignal) => new Promise<void>((resolver, rechazar) => {
  if (senal.aborted) return rechazar(new DOMException('Subida cancelada', 'AbortError'));
  const t = setTimeout(() => {
    senal.removeEventListener('abort', cancelar);
    resolver();
  }, ms);
  const cancelar = () => {
    clearTimeout(t);
    rechazar(new DOMException('Subida cancelada', 'AbortError'));
  };
  senal.addEventListener('abort', cancelar, { once: true });
});

const INTENTOS = 5;
const MAX_DESFASES = 4;

/** Envía una parte y va contando lo que sale, para que la barra avance de verdad. */
function enviarParte(uuid: string, desde: number, parte: Blob, alAvanzar: (enviado: number) => void, senal: AbortSignal) {
  return new Promise<{ recibido: number; desfase: boolean }>((resolver, rechazar) => {
    if (senal.aborted) return rechazar(new DOMException('Subida cancelada', 'AbortError'));
    const x = new XMLHttpRequest();
    const alAbortar = () => x.abort();
    const limpiar = () => senal.removeEventListener('abort', alAbortar);

    x.open('PUT', `/api/archivos/subidas/${uuid}?desde=${desde}`);
    x.timeout = 120_000;
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => alAvanzar(Math.min(desde + parte.size, desde + e.loaded));
    x.onload = () => {
      limpiar();
      let datos: { recibido?: number; mensaje?: string; error?: string } = {};
      try { datos = JSON.parse(x.responseText); } catch { /* respuesta sin cuerpo */ }
      if (x.status === 200) return resolver({ recibido: datos.recibido ?? desde + parte.size, desfase: false });
      if (x.status === 409 && datos.error === 'desfase') return resolver({ recibido: datos.recibido ?? 0, desfase: true });
      rechazar(new ErrorApi(x.status, datos.mensaje ?? 'No se pudo subir el archivo.', datos.error));
    };
    x.onerror = () => { limpiar(); rechazar(new ErrorApi(0, 'Se cortó la conexión.')); };
    x.ontimeout = () => { limpiar(); rechazar(new ErrorApi(0, 'La conexión tardó demasiado en responder.')); };
    x.onabort = () => { limpiar(); rechazar(new DOMException('Subida cancelada', 'AbortError')); };
    senal.addEventListener('abort', alAbortar, { once: true });
    x.send(parte);
  });
}

/** Solo se reintenta lo que puede arreglarse solo: cortes de red y fallos pasajeros del servidor. */
const pasajero = (e: unknown) => e instanceof ErrorApi && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504 || e.codigo === 'ocupado');

/**
 * Sube un archivo por partes. Si la red se corta, pregunta al servidor cuánto llegó y sigue desde ahí:
 * un video grande no vuelve a empezar de cero.
 */
export async function subirArchivo(
  archivo: File, destino: DestinoArchivo,
  o: { alAvanzar: (enviado: number) => void; alReintentar?: (intento: number) => void; senal: AbortSignal },
): Promise<ArchivoSubido> {
  const inicio = await api.post<{ uuid: string; tamanoParte: number }>(
    '/archivos/subidas', { nombre: archivo.name, tamano: archivo.size, destino }, o.senal,
  );
  let enviado = 0;
  let fallos = 0;
  let desfasesSeguidos = 0;
  try {
    while (enviado < archivo.size) {
      if (o.senal.aborted) throw new DOMException('Subida cancelada', 'AbortError');
      try {
        const r = await enviarParte(inicio.uuid, enviado, archivo.slice(enviado, enviado + inicio.tamanoParte), o.alAvanzar, o.senal);
        if (r.desfase) {
          if (++desfasesSeguidos > MAX_DESFASES) {
            throw new ErrorApi(409, 'La subida perdió sincronización repetidamente. Intente subir el archivo de nuevo.');
          }
        } else {
          desfasesSeguidos = 0;
        }
        enviado = r.recibido;
        o.alAvanzar(enviado);
        fallos = 0;
      } catch (e) {
        if ((e as Error).name === 'AbortError' || !pasajero(e) || ++fallos >= INTENTOS) throw e;
        o.alReintentar?.(fallos);
        await esperar(1500 * fallos, o.senal);
        // Lo que llegó antes del corte se conserva: se continúa desde ahí
        enviado = await api.get<{ recibido: number }>(`/archivos/subidas/${inicio.uuid}`, o.senal).then(r => r.recibido, () => enviado);
        o.alAvanzar(enviado);
      }
    }
    return await api.post<ArchivoSubido>(`/archivos/subidas/${inicio.uuid}/terminar`, {}, o.senal);
  } catch (e) {
    // Si no se va a continuar, no se deja la parte ocupando espacio en la NAS
    if (!(e instanceof ErrorApi && e.codigo === 'terminada')) api.borrar(`/archivos/subidas/${inicio.uuid}`).catch(() => {});
    throw e;
  }
}

export type ClaseArchivo = 'imagen' | 'video' | 'audio' | 'pdf' | 'texto' | 'otro';

/** Qué se puede abrir dentro del sistema (igual que en el servidor). */
export function claseDe(extension: string): ClaseArchivo {
  const ext = extension.toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp'].includes(ext)) return 'imagen';
  if (['mp4', 'm4v', 'webm', 'mov'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'opus', 'aac'].includes(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'txt') return 'texto';
  return 'otro';
}

export function verTamano(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const unidades = ['KB', 'MB', 'GB', 'TB'];
  let valor = bytes / 1024;
  let i = 0;
  while (valor >= 1024 && i < unidades.length - 1) { valor /= 1024; i++; }
  // En TB se muestran dos decimales, como el Explorador de Windows (9,92 TB): un decimal esconde casi 100 GB
  const decimales = valor >= 100 || i === 0 ? 0 : i === 3 ? 2 : 1;
  return `${valor.toFixed(decimales).replace('.', ',')} ${unidades[i]}`;
}

export const urlArchivo = (uuid: string, descargar = false) => `/api/archivos/${uuid}${descargar ? '?descargar=1' : ''}`;
export const urlMiniatura = (uuid: string) => `/api/archivos/${uuid}/miniatura`;

// ---- Lo que adjunta quien pide, sin cuenta (los mismos límites que revisa el servidor) ----
export const ADJUNTO_SOLICITANTE = {
  extensiones: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'],
  maximoBytes: 10 * 1024 * 1024,
  /** Cuántos se pueden elegir en un mismo envío */
  porEnvio: 5,
};

/** Envía una imagen de referencia a la solicitud. La clave del enlace personal viaja en una cabecera, no en la dirección. */
export async function subirAdjuntoSolicitante(codigo: string, clave: string, archivo: File) {
  let r: Response;
  try {
    r = await fetch(`/api/publico/solicitudes/${encodeURIComponent(codigo)}/adjuntos`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Clave': clave, 'X-Nombre': encodeURIComponent(archivo.name) },
      body: archivo,
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el sistema. Revise la red e intente de nuevo.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, datos.mensaje ?? 'No se pudo adjuntar el archivo.', datos.error);
}

/** Envía varios, uno tras otro. Devuelve los que no se pudieron adjuntar, con el motivo. */
export async function subirAdjuntosSolicitante(codigo: string, clave: string, archivos: File[]) {
  const fallidos: { archivo: File; motivo: string }[] = [];
  for (const archivo of archivos) {
    try { await subirAdjuntoSolicitante(codigo, clave, archivo); }
    catch (e) { fallidos.push({ archivo, motivo: (e as Error).message }); }
  }
  return fallidos;
}
