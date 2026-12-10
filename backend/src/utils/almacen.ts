import { createReadStream, promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { env } from '../config/env.js';

/** Carpetas del sistema dentro del almacén (ver 7.3 del plan). */
export const CARPETA_SUBIDAS = '_subiendo';
export const CARPETA_VISTAS = '_vistas';
export const CARPETA_PAPELERA = '_papelera';

/**
 * Dónde está el almacén visto desde este servidor. El equipo nunca escribe en la NAS:
 * sube el archivo al sistema y es el servidor el que lo guarda en su lugar.
 */
export function raizAlmacen(rutaBase: string) {
  if (env.archivosDir) return env.archivosDir;
  return env.esProduccion ? rutaBase : env.dirArchivosLocal;
}

/** Ruta completa de un archivo del almacén. Nunca sale de la raíz. */
export function rutaAbsoluta(raiz: string, relativa: string) {
  const completa = path.resolve(raiz, ...relativa.split('/'));
  const dentro = path.relative(path.resolve(raiz), completa);
  if (!dentro || dentro.startsWith('..') || path.isAbsolute(dentro)) throw new Error('Ruta fuera del almacén.');
  return completa;
}

/** Texto apto para nombre de carpeta o archivo: minúsculas, sin tildes ni ñ, con guiones. */
export function limpiar(texto: string, maximo: number) {
  const limpio = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return limpio.slice(0, maximo).replace(/-+$/, '');
}

/** Separa "Reel Vertical FINAL.MP4" en nombre limpio y extensión en minúsculas. */
export function partirNombre(original: string) {
  const base = path.basename(original.replace(/\\/g, '/'));
  const punto = base.lastIndexOf('.');
  const extension = punto > 0 ? base.slice(punto + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) : '';
  const nombre = limpiar(punto > 0 ? base.slice(0, punto) : base, 60) || 'archivo';
  return { nombre, extension };
}

// Programas y scripts: no son material de trabajo y pueden dañar la PC de quien los abra
const BLOQUEADAS = new Set([
  'exe', 'msi', 'msp', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh',
  'hta', 'jar', 'lnk', 'reg', 'dll', 'sys', 'sh', 'apk', 'gadget', 'inf', 'msc',
]);
export const extensionBloqueada = (extension: string) => BLOQUEADAS.has(extension);

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml', heic: 'image/heic',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  psd: 'image/vnd.adobe.photoshop', ai: 'application/postscript', eps: 'application/postscript', indd: 'application/x-indesign',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
};
export const mimeDe = (extension: string) => MIME[extension] ?? 'application/octet-stream';

/** Qué se puede mostrar dentro del navegador sin riesgo. Lo demás siempre se descarga. */
export type Clase = 'imagen' | 'video' | 'audio' | 'pdf' | 'texto' | 'otro';
export function claseDe(extension: string): Clase {
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp'].includes(extension)) return 'imagen';
  if (['mp4', 'm4v', 'webm', 'mov'].includes(extension)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'opus', 'aac'].includes(extension)) return 'audio';
  if (extension === 'pdf') return 'pdf';
  if (extension === 'txt') return 'texto';
  return 'otro';
}
/** Formatos de los que se genera miniatura. */
export const conMiniatura = (extension: string) => ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'tif', 'tiff'].includes(extension);

/** ¿El contenido empieza como corresponde a su extensión? (lo que llega sin sesión no se acepta solo por el nombre) */
export function firmaValida(extension: string, inicio: Buffer) {
  const empieza = (...bytes: number[]) => bytes.every((v, i) => inicio[i] === v);
  const texto = (desde: number, hasta: number) => inicio.subarray(desde, hasta).toString('latin1');
  switch (extension) {
    case 'jpg': case 'jpeg': return empieza(0xff, 0xd8, 0xff);
    case 'png': return empieza(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'gif': return texto(0, 4) === 'GIF8';
    case 'webp': return texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP';
    case 'pdf': return texto(0, 5) === '%PDF-';
    default: return false;
  }
}

export function sha256(archivo: string) {
  return new Promise<string>((resolver, rechazar) => {
    const huella = createHash('sha256');
    createReadStream(archivo).on('data', d => huella.update(d)).on('error', rechazar).on('end', () => resolver(huella.digest('hex')));
  });
}

export const existe = (ruta: string) => fs.access(ruta).then(() => true, () => false);

// ---------------------------------------------------------------------
// Estado del almacén
// ---------------------------------------------------------------------
export interface EstadoAlmacen {
  disponible: boolean;
  /** Por qué no se puede escribir, en palabras para TI. */
  motivo: string | null;
  codigoError: string | null;
  libreBytes: number | null;
  totalBytes: number | null;
}

function explicar(codigo: string | undefined) {
  switch (codigo) {
    case 'ENOENT': return 'No se encuentra la carpeta. Revise que la NAS esté encendida y que la carpeta compartida exista con ese nombre.';
    case 'EACCES':
    case 'EPERM': return 'La NAS rechazó el acceso. La cuenta de Windows que ejecuta el sistema no tiene guardados el usuario y la contraseña de la NAS, o ese usuario no puede escribir en la carpeta.';
    case 'ENOSPC': return 'La NAS no tiene espacio libre.';
    case 'TIEMPO':
    case 'ETIMEDOUT':
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
    case 'EHOSTDOWN': return 'La NAS no responde. Revise que esté encendida y conectada a la red.';
    case 'EROFS': return 'La carpeta está en modo de solo lectura.';
    default: return 'No se pudo escribir en la carpeta de archivos. Revise la conexión con la NAS y sus credenciales.';
  }
}

/** Prueba real: crea y borra un archivo pequeño. Una NAS apagada puede tardar en responder, por eso hay límite. */
export async function probarAlmacen(raiz: string, limiteMs = 8000): Promise<EstadoAlmacen> {
  const prueba = (async () => {
    await fs.mkdir(path.join(raiz, CARPETA_SUBIDAS), { recursive: true });
    const archivo = path.join(raiz, CARPETA_SUBIDAS, `.prueba-${process.pid}-${Date.now()}`);
    await fs.writeFile(archivo, 'ok');
    await fs.unlink(archivo);
    const espacio = await fs.statfs(raiz).catch(() => null);
    return {
      disponible: true, motivo: null, codigoError: null,
      libreBytes: espacio ? Number(espacio.bavail) * Number(espacio.bsize) : null,
      totalBytes: espacio ? Number(espacio.blocks) * Number(espacio.bsize) : null,
    };
  })();
  let reloj: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_r, rechazar) => {
    reloj = setTimeout(() => rechazar(Object.assign(new Error('Sin respuesta'), { code: 'TIEMPO' })), limiteMs);
  });
  try {
    return await Promise.race([prueba, limite]);
  } catch (e) {
    prueba.catch(() => {});
    const codigo = (e as NodeJS.ErrnoException).code;
    return { disponible: false, motivo: explicar(codigo), codigoError: codigo ?? null, libreBytes: null, totalBytes: null };
  } finally {
    clearTimeout(reloj);
  }
}
