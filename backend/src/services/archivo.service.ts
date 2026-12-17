import { createWriteStream, promises as fs } from 'node:fs';
import { createHash, randomUUID, type Hash } from 'node:crypto';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { bd, conContexto, type Consulta } from '../config/db.js';
import { env } from '../config/env.js';
import * as A from '../models/archivo.model.js';
import * as T from '../models/trabajo.model.js';
import * as Ticket from '../models/ticket.model.js';
import { obtenerParametro } from '../models/parametro.model.js';
import * as Evento from '../models/eventoSeguridad.model.js';
import * as Trabajos from './trabajo.service.js';
import * as Tickets from './ticket.service.js';
import { ErrorApp, invalido, noEncontrado, prohibido } from '../utils/errores.js';
import { logger } from '../utils/logger.js';
import { huellaToken } from '../utils/seguridad.js';
import { hoyLima } from '../utils/validacion.js';
import {
  CARPETA_PAPELERA, CARPETA_SUBIDAS, CARPETA_VISTAS, claseDe, conMiniatura, existe, extensionBloqueada, firmaValida, limpiar, mimeDe, partirNombre,
  probarAlmacen, raizAlmacen, rutaAbsoluta, sha256, type EstadoAlmacen,
} from '../utils/almacen.js';

type Usuario = Trabajos.Usuario;

/** A qué se adjunta lo que se sube. El servidor decide la carpeta y el nombre: nadie los elige. */
export type Destino =
  | { tipo: 'version'; trabajo: string; versionId: number }
  | { tipo: 'evidencia'; trabajo: string; versionId: number }
  | { tipo: 'ticket'; ticket: string };

/** Tamaño de cada parte que envía el navegador y máximo que el servidor acepta por petición. */
export const TAMANO_PARTE = 8 * 1024 * 1024;
const MAXIMO_POR_PETICION = 64 * 1024 * 1024;
const MAXIMO_EVIDENCIA = 50 * 1024 * 1024;
const TTL_ALMACEN_MS = 60_000;

const conflicto = (m: string, codigo = 'estado') => new ErrorApp(409, m, codigo);

// ---------------------------------------------------------------------
// Almacén: dónde se guarda y si se puede escribir (soporte multi-almacén con TTL)
// ---------------------------------------------------------------------
let almacenActivoCache: { valor: A.Almacen; en: number } | null = null;
const almacenesPorId = new Map<number, { valor: A.Almacen; en: number }>();

async function ubicacion() {
  const ahora = Date.now();
  if (!almacenActivoCache || ahora - almacenActivoCache.en > TTL_ALMACEN_MS) {
    const activo = await A.almacenActivo(bd());
    if (!activo) throw new ErrorApp(503, 'No hay un almacén de archivos configurado. Avise a TI.', 'almacen');
    almacenActivoCache = { valor: activo, en: ahora };
    almacenesPorId.set(activo.id, almacenActivoCache);
  }
  return { almacen: almacenActivoCache.valor, raiz: raizAlmacen(almacenActivoCache.valor.ruta_base) };
}

async function ubicacionDe(almacenId: number) {
  const ahora = Date.now();
  const guardado = almacenesPorId.get(almacenId);
  if (guardado && ahora - guardado.en <= TTL_ALMACEN_MS) {
    return { almacen: guardado.valor, raiz: raizAlmacen(guardado.valor.ruta_base) };
  }
  const encontrado = await A.almacenPorId(bd(), almacenId);
  if (!encontrado) return ubicacion();
  almacenesPorId.set(almacenId, { valor: encontrado, en: ahora });
  return { almacen: encontrado, raiz: raizAlmacen(encontrado.ruta_base) };
}

/** Ruta que el equipo usa en el Explorador de Windows para llegar a la misma carpeta. */
function raizParaElEquipo(almacen: A.Almacen) {
  if (env.archivosDir.startsWith('\\\\')) return env.archivosDir;
  return env.archivosDir || env.esProduccion ? almacen.ruta_base : env.dirArchivosLocal;
}

let ultimaPrueba: { en: number; estado: EstadoAlmacen } | null = null;

export async function estadoAlmacen(forzar = false) {
  if (forzar) almacenActivoCache = null;
  const { almacen, raiz } = await ubicacion();
  const vigencia = ultimaPrueba?.estado.disponible ? 60_000 : 10_000;
  if (forzar || !ultimaPrueba || Date.now() - ultimaPrueba.en > vigencia) {
    ultimaPrueba = { en: Date.now(), estado: await probarAlmacen(raiz) };
  }
  return {
    ...ultimaPrueba.estado,
    almacen: almacen.codigo,
    rutaServidor: raiz,
    rutaEquipo: raizParaElEquipo(almacen),
    enNas: !!env.archivosDir || env.esProduccion,
    revisadoEn: new Date(ultimaPrueba.en),
  };
}

async function exigirAlmacen() {
  const estado = await estadoAlmacen();
  if (!estado.disponible) {
    throw new ErrorApp(503, 'No se puede guardar archivos en este momento: el sistema no logra escribir en la NAS. Avise a TI.', 'almacen');
  }
}

/** Un fallo del disco o de la red no es culpa de quien sube: se le dice qué pasa y a quién avisar. */
function traducir(e: unknown) {
  if (e instanceof ErrorApp) return e;
  const codigo = (e as NodeJS.ErrnoException)?.code;
  if (codigo === 'ENOSPC') return new ErrorApp(507, 'La NAS se quedó sin espacio. Avise a TI.', 'almacen');
  if (codigo && /^E[A-Z]+$/.test(codigo) && (e as NodeJS.ErrnoException).syscall) {
    ultimaPrueba = null;
    logger.error('Error de E/S en el almacén de archivos', { err: e, codigo });
    return new ErrorApp(503, 'No se pudo guardar el archivo en la NAS. Intente de nuevo; si se repite, avise a TI.', 'almacen');
  }
  return e;
}

// ---------------------------------------------------------------------
// Carpetas y nombres (7.3 del plan)
// ---------------------------------------------------------------------
async function carpetaTrabajo(c: Consulta, almacenId: number, raiz: string, t: { codigo: string; titulo: string; area_id: number }) {
  const anio = t.codigo.split('-')[1];
  const area = (await A.codigoArea(c, t.area_id)).replace(/^MKT_/, '') || 'MKT';
  const prefijo = `${anio}/${area}/${t.codigo}_`;
  // Si el título cambia, la carpeta no se renombra: manda el código
  const usada = await A.carpetaExistente(c, almacenId, prefijo);
  if (usada) return { ruta: usada.split('/').slice(0, 3).join('/'), nueva: false };
  let nombres: string[] = [];
  try {
    nombres = await fs.readdir(rutaAbsoluta(raiz, `${anio}/${area}`));
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') throw e;
  }
  const enDisco = nombres.find(n => n.startsWith(`${t.codigo}_`));
  if (enDisco) return { ruta: `${anio}/${area}/${enDisco}`, nueva: false };
  return { ruta: `${prefijo}${limpiar(t.titulo, 30) || 'trabajo'}`, nueva: true };
}

interface Lugar {
  carpeta: string;
  prefijo: string;
  vincular: (c: Consulta, archivoId: number) => Promise<unknown>;
  trabajo?: string;
}

/** Revisa que la persona pueda adjuntar a ese destino ahora mismo y dice dónde se guarda. */
async function resolverDestino(
  c: Consulta,
  u: Usuario,
  d: Destino,
  archivo: { extension: string; tamano: number },
  bloquear = false,
): Promise<Lugar> {
  const { almacen, raiz } = await ubicacion();
  if (d.tipo === 'ticket') {
    if (!u.permisos.includes('ticket.ver')) throw prohibido();
    const tk = await Ticket.buscarPorCodigo(c, d.ticket, bloquear);
    if (!tk || !Tickets.puedeVer(u, tk)) throw noEncontrado('No existe una solicitud con ese código.');
    if (Tickets.FINALES.includes(tk.estado)) throw conflicto('La solicitud ya está cerrada: no admite más adjuntos.');
    return {
      carpeta: `Solicitudes/${tk.codigo.split('-')[1]}/${tk.codigo}`,
      prefijo: `${tk.codigo}_`,
      vincular: (cx, id) => A.vincularTicket(cx, tk.id, id),
    };
  }

  const { t, participa } = await Trabajos.cargar(c, u, d.trabajo, bloquear);
  const v = (await T.versiones(c, t.id)).find(x => x.id === d.versionId);
  if (!v) throw noEncontrado('La versión no pertenece a este trabajo.');
  const e = (await T.etapas(c, t.id)).find(x => x.id === v.trabajo_etapa_id)!;
  const etapa = limpiar(e.codigo, 30).toUpperCase().replace(/-/g, '_');
  const base = (await carpetaTrabajo(c, almacen.id, raiz, t)).ruta;

  if (d.tipo === 'evidencia') {
    if (!u.permisos.includes('aprobacion.registrar_tercero')) throw prohibido('No tiene permiso para registrar decisiones de otra persona.');
    if (t.estado !== 'en_revision' || v.estado !== 'enviada') throw conflicto('Esta versión ya no espera una decisión.');
    if (!['imagen', 'pdf', 'audio'].includes(claseDe(archivo.extension))) {
      throw invalido('La evidencia debe ser una captura (imagen o PDF) o un audio.');
    }
    if (archivo.tamano > MAXIMO_EVIDENCIA) throw invalido('La evidencia no puede pesar más de 50 MB.');
    return { carpeta: `${base}/EVIDENCIAS`, prefijo: `${t.codigo}_EVIDENCIA_${etapa}_v${v.numero}_`, vincular: async () => {}, trabajo: t.codigo };
  }

  if (!Trabajos.puedeEditar(u, participa)) throw prohibido();
  if (!['en_curso', 'por_corregir'].includes(t.estado)) {
    throw conflicto(`No se pueden subir archivos con el trabajo en estado "${Trabajos.ESTADOS[t.estado]}".`);
  }
  if (v.estado !== 'borrador') throw conflicto('Esta versión ya se envió y no admite más archivos. Si hay correcciones, se abrirá una versión nueva.');
  if (e.tipo !== 'produccion') throw invalido(`La etapa "${e.nombre}" no lleva archivos.`);
  return {
    carpeta: `${base}/${e.orden}_${etapa}/v${v.numero}`,
    prefijo: `${t.codigo}_${etapa}_v${v.numero}_`,
    vincular: (cx, id) => A.vincularVersion(cx, v.id, id),
    trabajo: t.codigo,
  };
}

// ---------------------------------------------------------------------
// Subida por partes (reanudable)
// ---------------------------------------------------------------------
const huellas = new Map<string, { hash: Hash; bytes: number; vistoEn: number }>();
const recibiendo = new Set<string>();

const tamanoEnDisco = (ruta: string) => fs.stat(ruta).then(s => s.size, () => 0);

async function subidaPropia(u: Usuario, uuid: string) {
  const a = await A.buscarPorUuid(bd(), uuid);
  if (!a || a.creado_por !== u.id) throw noEncontrado('No existe esa subida.');
  if (a.estado !== 'subiendo') throw conflicto('Esa subida ya terminó.', 'terminada');
  const { raiz } = await ubicacionDe(a.almacen_id);
  return { a, raiz, parte: rutaAbsoluta(raiz, a.ruta_relativa) };
}

export async function iniciarSubida(u: Usuario, d: { nombre: string; tamano: number; destino: Destino }) {
  const original = path.basename(d.nombre.replace(/\\/g, '/')).trim().slice(0, 200);
  const { extension } = partirNombre(original);
  if (!original) throw invalido('El archivo no tiene nombre.');
  if (extensionBloqueada(extension)) throw invalido(`No se pueden subir archivos .${extension} (programas o scripts). Si hace falta, envíelo dentro de un .zip.`);
  if (d.tamano <= 0) throw invalido('El archivo está vacío.');
  const maximoMb = await obtenerParametro<number>(bd(), 'archivo.tamano_max_mb', 8192);
  if (d.tamano > maximoMb * 1024 * 1024) {
    throw invalido(`El archivo supera el máximo de ${maximoMb >= 1024 ? `${Math.round(maximoMb / 1024)} GB` : `${maximoMb} MB`}.`);
  }
  await exigirAlmacen();
  const { almacen } = await ubicacion();
  const estado = await estadoAlmacen();
  if (estado.libreBytes !== null && estado.libreBytes < d.tamano + 1024 ** 3) {
    throw new ErrorApp(507, 'No hay espacio suficiente en la NAS para este archivo. Avise a TI.', 'almacen');
  }
  return conContexto({ usuarioId: u.id, ip: u.ip }, async c => {
    await resolverDestino(c, u, d.destino, { extension, tamano: d.tamano });
    const nuevo = await A.crearSubida(c, {
      almacenId: almacen.id, nombreOriginal: original, extension, mime: mimeDe(extension), tamano: d.tamano, destino: d.destino,
    });
    return { uuid: nuevo.uuid, recibido: 0, tamanoParte: TAMANO_PARTE };
  });
}

export async function estadoSubida(u: Usuario, uuid: string) {
  const { a, parte } = await subidaPropia(u, uuid);
  return { uuid: a.uuid, recibido: await tamanoEnDisco(parte), tamano: a.tamano_bytes, tamanoParte: TAMANO_PARTE };
}

/**
 * Agrega una parte al final. `desde` es cuánto cree el navegador que ya llegó: si no coincide
 * (se cortó la red a media parte), se le responde con lo recibido y continúa desde ahí.
 */
export async function recibirParte(u: Usuario, uuidCrudo: string, desde: number, flujo: Readable) {
  const uuid = uuidCrudo.toLowerCase();
  if (recibiendo.has(uuid)) throw conflicto('Ya se está recibiendo otra parte de este archivo.', 'ocupado');
  recibiendo.add(uuid);
  try {
    const { a, parte } = await subidaPropia(u, uuid);
    const actual = await tamanoEnDisco(parte);
    if (desde !== actual) return { ok: false as const, recibido: actual };
    const restante = a.tamano_bytes - actual;
    if (restante <= 0) return { ok: true as const, recibido: actual };

    let huella = huellas.get(uuid);
    if (actual === 0) huellas.set(uuid, huella = { hash: createHash('sha256'), bytes: 0, vistoEn: Date.now() });
    else if (huella && huella.bytes !== actual) { huellas.delete(uuid); huella = undefined; }

    let llegado = 0;
    let exceso: ErrorApp | null = null;
    const limiteDescarte = Math.min(restante, MAXIMO_POR_PETICION) + 2 * 1024 * 1024;
    const contador = new Transform({
      transform(trozo: Buffer, _codificacion, listo) {
        llegado += trozo.length;
        if (exceso) {
          // Evita drenar streams infinitos de un cliente malicioso
          if (llegado > limiteDescarte) return listo(exceso);
          return listo();
        }
        if (llegado > restante) exceso = new ErrorApp(400, 'Llegaron más datos que el tamaño declarado del archivo.', 'datos_invalidos');
        else if (llegado > MAXIMO_POR_PETICION) exceso = new ErrorApp(413, 'La parte enviada es demasiado grande.', 'datos_invalidos');
        if (exceso) return listo();
        huella?.hash.update(trozo);
        listo(null, trozo);
      },
    });
    try {
      await fs.mkdir(path.dirname(parte), { recursive: true });
      await pipeline(flujo, contador, createWriteStream(parte, { flags: 'a' }));
    } catch (e) {
      huellas.delete(uuid);
      if (exceso) {
        await fs.truncate(parte, actual).catch(err => logger.warn('Error al truncar parte tras exceso', { uuid, err }));
        throw exceso;
      }
      throw traducir(e);
    }
    if (exceso) {
      huellas.delete(uuid);
      await fs.truncate(parte, actual).catch(err => logger.warn('Error al truncar parte tras exceso', { uuid, err }));
      throw exceso;
    }
    if (huella) {
      huella.bytes = actual + llegado;
      huella.vistoEn = Date.now();
    }
    await A.tocar(bd(), a.id);
    return { ok: true as const, recibido: actual + llegado };
  } finally {
    recibiendo.delete(uuid);
  }
}

export async function cancelarSubida(u: Usuario, uuidCrudo: string) {
  const uuid = uuidCrudo.toLowerCase();
  if (recibiendo.has(uuid)) throw conflicto('Hay una parte en curso para este archivo. Intente nuevamente en un segundo.', 'ocupado');
  recibiendo.add(uuid);
  try {
    const { a, parte } = await subidaPropia(u, uuid);
    huellas.delete(uuid);
    await fs.unlink(parte).catch(e => {
      if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') logger.warn('No se pudo borrar parte al cancelar subida', { uuid, err: e });
    });
    await conContexto({ usuarioId: u.id, ip: u.ip, motivo: 'Subida cancelada' }, c => A.borrar(c, a.id));
    return { ok: true };
  } finally {
    recibiendo.delete(uuid);
  }
}

/** Comprueba que llegó completo, lo mueve a su carpeta definitiva y lo adjunta a su destino. */
export async function terminarSubida(u: Usuario, uuidCrudo: string) {
  const uuid = uuidCrudo.toLowerCase();
  if (recibiendo.has(uuid)) throw conflicto('Aún se está recibiendo una parte de este archivo.', 'ocupado');
  recibiendo.add(uuid);
  try {
    const { a, raiz, parte } = await subidaPropia(u, uuid);
    const recibido = await tamanoEnDisco(parte);
    if (recibido !== a.tamano_bytes) throw conflicto('La subida no está completa. Vuelva a intentarlo.', 'incompleta');
    const guardada = huellas.get(uuid);
    let hash: string;
    try {
      hash = guardada && guardada.bytes === recibido ? guardada.hash.digest('hex') : await sha256(parte);
    } catch (e) { throw traducir(e); }
    huellas.delete(uuid);

    const destino = a.metadatos.destino as Destino;
    let finalMovido = '';
    let lugar: Lugar;
    let relativa = '';
    try {
      lugar = await conContexto({ usuarioId: u.id, ip: u.ip }, async c => {
        // Bloquea tanto la fila del archivo como la entidad destino (ticket/trabajo) para serializar nombres y estado
        const bloqueado = await A.buscarPorUuid(c, uuid, true);
        if (!bloqueado || bloqueado.creado_por !== u.id) throw noEncontrado('No existe esa subida.');
        if (bloqueado.estado !== 'subiendo') throw conflicto('Esa subida ya terminó.', 'terminada');
        const l = await resolverDestino(c, u, destino, { extension: bloqueado.extension, tamano: bloqueado.tamano_bytes }, true);
        const { nombre, extension } = partirNombre(bloqueado.nombre_original);
        for (let n = 1; ; n++) {
          relativa = `${l.carpeta}/${l.prefijo}${nombre}${n > 1 ? `-${n}` : ''}${extension ? `.${extension}` : ''}`;
          if (!(await A.rutaOcupada(c, bloqueado.almacen_id, relativa)) && !(await existe(rutaAbsoluta(raiz, relativa)))) break;
        }
        // Primero reservamos en la base (si hay conflicto UNIQUE, no tocamos el disco)
        await A.actualizar(c, bloqueado.id, { ruta_relativa: relativa, hash_sha256: hash, estado: 'disponible' });
        await l.vincular(c, bloqueado.id);
        const destinoFinal = rutaAbsoluta(raiz, relativa);
        await fs.mkdir(path.dirname(destinoFinal), { recursive: true });
        await fs.rename(parte, destinoFinal);
        finalMovido = destinoFinal;
        return l;
      });
    } catch (e) {
      // Solo devuelve el archivo si ESTA llamada efectivamente lo movió a destinoFinal
      if (finalMovido) {
        await fs.rename(finalMovido, parte).catch(err => logger.error('Error al revertir movimiento de archivo tras fallo de BD', { uuid, finalMovido, err }));
      }
      throw traducir(e);
    }

    await generarMiniatura(raiz, a.id, a.uuid, a.extension, relativa, { usuarioId: u.id, ip: u.ip })
      .catch(e => logger.warn('Error generando miniatura', { uuid, err: e }));
    if (lugar.trabajo) programarPorTrabajo(lugar.trabajo, () => escribirLeeme(lugar.trabajo!));
    const repetido = await A.duplicado(bd(), hash, a.id, {
      verConfidenciales: u.permisos.includes('confidencial.ver'),
      personaId: u.personaId,
    });
    const listo = (await A.buscarPorUuid(bd(), uuid))!;
    return {
      uuid,
      nombre: listo.nombre_original,
      extension: listo.extension,
      tamano_bytes: listo.tamano_bytes,
      tiene_miniatura: !!listo.miniatura_ruta,
      duplicadoDe: repetido ? { nombre: repetido.nombre_original, trabajo: repetido.trabajo, ticket: repetido.ticket } : null,
    };
  } finally {
    recibiendo.delete(uuid);
  }
}

let sharpCacheConfigurado = false;

async function generarMiniatura(
  raiz: string,
  id: number,
  uuid: string,
  extension: string,
  relativa: string,
  ctx?: { usuarioId?: number | null; ip?: string | null },
) {
  if (!conMiniatura(extension)) return;
  const sharp = (await import('sharp')).default;
  // Sin esto la librería deja abierto el original un rato y en Windows no se puede mover ni quitar enseguida
  if (!sharpCacheConfigurado) {
    sharp.cache({ files: 0 });
    sharpCacheConfigurado = true;
  }
  const destino = `${CARPETA_VISTAS}/${uuid.slice(0, 2)}/${uuid}.webp`;
  const imagen = sharp(rutaAbsoluta(raiz, relativa), { failOn: 'none', limitInputPixels: 100_000_000 });
  const datos = await imagen.metadata();
  await fs.mkdir(path.dirname(rutaAbsoluta(raiz, destino)), { recursive: true });
  await imagen.rotate().resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78 }).toFile(rutaAbsoluta(raiz, destino));
  await conContexto({ usuarioId: ctx?.usuarioId ?? null, ip: ctx?.ip ?? null }, c =>
    A.actualizar(c, id, { miniatura_ruta: destino, ancho_px: datos.width ?? null, alto_px: datos.height ?? null }),
  );
}

// ---------------------------------------------------------------------
// Adjuntos del solicitante (sin sesión): una imagen de referencia al pedir o al responder
// ---------------------------------------------------------------------
/** Límites de lo que puede adjuntar quien no tiene cuenta: solo imágenes o PDF, livianos y pocos. */
export const ADJUNTO_SOLICITANTE = {
  extensiones: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'],
  maximoBytes: 10 * 1024 * 1024,
  maximoPorSolicitud: 10,
  /** Mientras Marketing todavía no empieza a trabajar la solicitud */
  estados: ['nuevo', 'por_aprobar', 'requiere_info'] as Ticket.EstadoTicket[],
};

/** La solicitud, si quien adjunta trae su enlace personal y todavía se le puede agregar algo. */
async function solicitudParaAdjuntar(c: Consulta, codigo: string, clave: string, bloquear: boolean) {
  const t = await Ticket.consultaPublica(c, codigo, bloquear);
  if (!t || !t.clave_validacion_hash || t.clave_validacion_hash !== huellaToken(clave)) {
    throw new ErrorApp(403, 'El enlace personal no es correcto. Envíe el archivo a Marketing por el medio habitual.', 'clave');
  }
  if (!ADJUNTO_SOLICITANTE.estados.includes(t.estado)) {
    throw conflicto('Esta solicitud ya no admite archivos del solicitante. Envíelos a Marketing por el medio habitual.');
  }
  if (await A.contarDeSolicitante(c, t.id) >= ADJUNTO_SOLICITANTE.maximoPorSolicitud) {
    throw conflicto(`Una solicitud admite hasta ${ADJUNTO_SOLICITANTE.maximoPorSolicitud} archivos del solicitante.`, 'limite');
  }
  return t;
}

/**
 * Guarda una imagen (o PDF) que el solicitante adjunta a su solicitud. Llega en una sola petición,
 * se comprueba que sea lo que dice ser y queda junto a los demás adjuntos de la solicitud.
 */
export async function guardarAdjuntoSolicitante(
  d: { codigo: string; clave: string; nombre: string; declarado: number | null; ip: string | null }, flujo: Readable,
) {
  const maximo = ADJUNTO_SOLICITANTE.maximoBytes;
  const muyGrande = () => new ErrorApp(413, `Cada archivo puede pesar hasta ${maximo / 1024 / 1024} MB.`, 'datos_invalidos');
  const original = path.basename(d.nombre.replace(/\\/g, '/')).trim().slice(0, 200);
  const { nombre, extension } = partirNombre(original);
  if (!original) throw invalido('El archivo no tiene nombre.');
  if (!ADJUNTO_SOLICITANTE.extensiones.includes(extension)) throw invalido('Solo se pueden adjuntar imágenes (JPG, PNG, WEBP o GIF) o un PDF.');
  if (d.declarado !== null && d.declarado > maximo) throw muyGrande();
  await solicitudParaAdjuntar(bd(), d.codigo, d.clave, false);
  await exigirAlmacen();
  const { almacen, raiz } = await ubicacion();

  // 1. Se recibe en la carpeta de espera, contando lo que llega
  const parte = rutaAbsoluta(raiz, `${CARPETA_SUBIDAS}/solicitante-${randomUUID()}.parte`);
  const descartar = () => fs.unlink(parte).catch(() => {});
  const huella = createHash('sha256');
  let inicio = Buffer.alloc(0);
  let llegado = 0;
  let exceso = false;
  const limiteDescarte = maximo + 6 * 1024 * 1024;
  const contador = new Transform({
    transform(trozo: Buffer, _codificacion, listo) {
      llegado += trozo.length;
      if (exceso) {
        if (llegado > limiteDescarte) return listo(muyGrande());
        return listo();
      }
      if (llegado > maximo) { exceso = true; return listo(); }
      if (inicio.length < 16) inicio = Buffer.concat([inicio, trozo.subarray(0, 16 - inicio.length)]);
      huella.update(trozo);
      listo(null, trozo);
    },
  });
  try {
    await fs.mkdir(path.dirname(parte), { recursive: true });
    await pipeline(flujo, contador, createWriteStream(parte));
  } catch (e) {
    await descartar();
    if (exceso) throw muyGrande();
    throw traducir(e);
  }
  if (exceso || !llegado || !firmaValida(extension, inicio)) {
    await descartar();
    throw exceso ? muyGrande()
      : invalido(llegado ? 'El archivo no es una imagen ni un PDF válido.' : 'El archivo está vacío.');
  }

  // 2. Pasa a la carpeta de la solicitud y queda adjunto
  let finalMovido = '';
  let relativa = '';
  let nuevo: { id: number; uuid: string };
  try {
    nuevo = await conContexto({ ip: d.ip, motivo: 'Archivo adjuntado por el solicitante' }, async c => {
      const t = await solicitudParaAdjuntar(c, d.codigo, d.clave, true);
      const carpeta = `Solicitudes/${t.codigo.split('-')[1]}/${t.codigo}`;
      for (let n = 1; ; n++) {
        relativa = `${carpeta}/${t.codigo}_${nombre}${n > 1 ? `-${n}` : ''}.${extension}`;
        if (!(await A.rutaOcupada(c, almacen.id, relativa)) && !(await existe(rutaAbsoluta(raiz, relativa)))) break;
      }
      const a = await A.crearDisponible(c, {
        almacenId: almacen.id, ruta: relativa, nombreOriginal: original, extension, mime: mimeDe(extension), tamano: llegado,
        hash: huella.digest('hex'), metadatos: { destino: { tipo: 'ticket', ticket: t.codigo }, origen: 'solicitante' },
      });
      await A.vincularTicket(c, t.id, a.id);
      const destino = rutaAbsoluta(raiz, relativa);
      await fs.mkdir(path.dirname(destino), { recursive: true });
      await fs.rename(parte, destino);
      finalMovido = destino;
      return a;
    });
  } catch (e) {
    if (finalMovido) {
      await fs.unlink(finalMovido).catch(err => logger.error('Error limpiando adjunto tras fallo de BD', { finalMovido, err }));
    }
    await descartar();
    throw traducir(e);
  }
  await generarMiniatura(raiz, nuevo.id, nuevo.uuid, extension, relativa, { ip: d.ip })
    .catch(e => logger.warn('Error generando miniatura de adjunto solicitante', { uuid: nuevo.uuid, err: e }));
  return { nombre: original, tamano_bytes: llegado };
}

/** Borra las partes de subidas que nadie retomó en dos días y depura hashes huérfanos en memoria. */
export async function limpiarSubidasAbandonadas() {
  const ahora = Date.now();
  for (const [uuid, h] of huellas) {
    if (!recibiendo.has(uuid) && ahora - h.vistoEn > 3600_000) huellas.delete(uuid);
  }

  for (const a of await A.subidasAbandonadas(bd(), 48)) {
    if (recibiendo.has(a.uuid)) continue;
    huellas.delete(a.uuid);
    const { raiz } = await ubicacionDe(a.almacen_id);
    await fs.unlink(rutaAbsoluta(raiz, a.ruta_relativa)).catch(() => {});
    await A.borrar(bd(), a.id);
  }
  // Evidencias que nunca se unieron a una decisión: a la papelera, para que no queden sueltas en la carpeta
  for (const a of await A.evidenciasSueltas(bd(), 48)) {
    const { raiz } = await ubicacionDe(a.almacen_id);
    const papelera = `${CARPETA_PAPELERA}/${hoyLima().slice(0, 7)}/${a.uuid}_${path.basename(a.ruta_relativa)}`;
    try {
      await fs.mkdir(path.dirname(rutaAbsoluta(raiz, papelera)), { recursive: true });
      if (await existe(rutaAbsoluta(raiz, a.ruta_relativa))) await fs.rename(rutaAbsoluta(raiz, a.ruta_relativa), rutaAbsoluta(raiz, papelera));
      await A.actualizar(bd(), a.id, { ruta_relativa: papelera, estado: 'eliminado', eliminado: true, miniatura_ruta: null });
      if (a.miniatura_ruta) await fs.unlink(rutaAbsoluta(raiz, a.miniatura_ruta)).catch(() => {});
    } catch (e) {
      logger.error('Error limpiando evidencia suelta', { uuid: a.uuid, err: e });
    }
  }
}

// ---------------------------------------------------------------------
// Ver, descargar y quitar
// ---------------------------------------------------------------------
/** Quien puede ver el trabajo o la solicitud puede ver sus archivos. `c` es la conexión en uso (puede ser una transacción). */
async function exigirAcceso(c: Consulta, u: Usuario, a: A.Archivo) {
  const v = await A.vinculo(c, a.id);
  if (!v) {
    if (a.creado_por !== u.id) throw noEncontrado('No existe ese archivo.');
    return null;
  }
  if (v.tipo === 'ticket') {
    if (!u.permisos.includes('ticket.ver')) throw prohibido();
    const tk = await Ticket.buscarPorCodigo(c, v.codigo);
    if (!tk || !Tickets.puedeVer(u, tk)) throw noEncontrado('No existe ese archivo.');
  } else {
    if (!u.permisos.includes('trabajo.ver')) throw prohibido();
    await Trabajos.cargar(c, u, v.codigo);
  }
  return v;
}

export async function abrir(u: Usuario, uuid: string, modo: 'ver' | 'descargar' | 'miniatura', agente: string | null = null) {
  const a = await A.buscarPorUuid(bd(), uuid);
  if (!a || a.estado !== 'disponible') throw noEncontrado('No existe ese archivo.');
  await exigirAcceso(bd(), u, a);
  const { raiz } = await ubicacionDe(a.almacen_id);
  if (modo === 'miniatura') {
    if (!a.miniatura_ruta) throw noEncontrado('Este archivo no tiene miniatura.');
    return { ruta: rutaAbsoluta(raiz, a.miniatura_ruta), mime: 'image/webp', nombre: `${a.uuid}.webp`, adjunto: false };
  }
  // Solo se muestra dentro del navegador lo que no puede ejecutar nada; lo demás se descarga
  const adjunto = modo === 'descargar' || claseDe(a.extension) === 'otro';
  if (adjunto && !u.permisos.includes('archivo.descargar_original')) throw prohibido('No tiene permiso para descargar archivos originales.');
  const ruta = rutaAbsoluta(raiz, a.ruta_relativa);
  if (!(await existe(ruta))) throw noEncontrado('El archivo no está en la NAS. Avise a TI.');
  // Queda anotado quién se llevó un original (RNF-04); verlo en pantalla no cuenta como descarga
  if (adjunto) {
    await Evento.registrar(bd(), {
      tipo: 'descarga_archivo', usuarioId: u.id, ip: u.ip, agente,
      detalle: { archivo: a.uuid, nombre: a.nombre_original },
    });
  }
  return {
    ruta,
    mime: adjunto && claseDe(a.extension) === 'otro' ? 'application/octet-stream' : mimeDe(a.extension),
    nombre: a.nombre_original,
    adjunto,
  };
}

/** Quita un archivo de un borrador o de una solicitud. El archivo pasa a la papelera de la NAS; no se borra. */
export async function eliminar(u: Usuario, uuid: string) {
  let raizArchivo = '';
  let miniatura: string | null = null;
  let movido: { de: string; a: string } | null = null;
  try {
    await conContexto({ usuarioId: u.id, ip: u.ip, motivo: 'Archivo quitado' }, async c => {
      const a = await A.buscarPorUuid(c, uuid, true);
      if (!a || a.estado !== 'disponible') throw noEncontrado('No existe ese archivo.');
      const { raiz } = await ubicacionDe(a.almacen_id);
      raizArchivo = raiz;
      const v = await exigirAcceso(c, u, a);
      const propio = a.creado_por === u.id;
      if (!propio && !u.permisos.includes('archivo.eliminar')) throw prohibido('Solo quien lo subió o quien coordina puede quitar este archivo.');
      if (v?.tipo === 'evidencia') throw conflicto('La evidencia de una decisión no se puede quitar.');
      if (v?.tipo === 'version') {
        if (v.version_estado !== 'borrador') throw conflicto('Esta versión ya se envió: sus archivos no se pueden quitar.');
        const { participa } = await Trabajos.cargar(c, u, v.codigo, true);
        if (!Trabajos.puedeEditar(u, participa)) throw prohibido();
        await A.desvincularVersion(c, a.id);
      }
      if (v?.tipo === 'ticket') {
        const tk = await Ticket.buscarPorCodigo(c, v.codigo, true);
        if (!tk || !Tickets.puedeVer(u, tk)) throw noEncontrado('No existe ese archivo.');
        if (Tickets.FINALES.includes(tk.estado)) throw conflicto('La solicitud ya está cerrada: no se pueden quitar sus archivos.');
        await A.desvincularTicket(c, a.id);
      }

      const mes = hoyLima().slice(0, 7);
      const papelera = `${CARPETA_PAPELERA}/${mes}/${a.uuid}_${path.basename(a.ruta_relativa)}`;
      const origen = rutaAbsoluta(raiz, a.ruta_relativa);
      const destino = rutaAbsoluta(raiz, papelera);
      await A.actualizar(c, a.id, { ruta_relativa: papelera, estado: 'eliminado', eliminado: true, miniatura_ruta: null });
      await fs.mkdir(path.dirname(destino), { recursive: true });
      if (await existe(origen)) { await fs.rename(origen, destino); movido = { de: destino, a: origen }; }
      miniatura = a.miniatura_ruta;
    });
  } catch (e) {
    const m = movido as { de: string; a: string } | null;
    if (m) await fs.rename(m.de, m.a).catch(err => logger.error('Error revirtiendo archivo desde papelera', { uuid, err }));
    throw traducir(e);
  }
  if (miniatura && raizArchivo) await fs.unlink(rutaAbsoluta(raizArchivo, miniatura)).catch(() => {});
  return { ok: true };
}

/** Evidencia subida por la misma persona para esa versión y que todavía no respalda ninguna decisión. */
export async function evidenciaParaDecision(c: Consulta, u: Usuario, uuid: string, trabajo: string, versionId: number) {
  const a = await A.buscarPorUuid(c, uuid, true);
  const d = a?.metadatos.destino as Destino | undefined;
  if (!a || a.estado !== 'disponible' || a.creado_por !== u.id || d?.tipo !== 'evidencia'
    || d.trabajo.toUpperCase() !== trabajo.toUpperCase() || d.versionId !== versionId || await A.vinculo(c, a.id)) {
    throw invalido('La evidencia adjunta no es válida. Vuelva a subirla.');
  }
  return a.id;
}

// ---------------------------------------------------------------------
// Lo que el sistema deja ordenado en la carpeta del trabajo
// ---------------------------------------------------------------------
const tareas = new Set<Promise<void>>();
const colasPorTrabajo = new Map<string, Promise<void>>();

/** Tareas serializadas por código de trabajo para evitar colisiones concurrentes en FINAL/ y LEEME.txt. */
function programarPorTrabajo(codigo: string, tarea: () => Promise<void>) {
  const clave = codigo.toUpperCase();
  const previa = colasPorTrabajo.get(clave) ?? Promise.resolve();
  const siguiente = previa.then(tarea).catch(e => {
    logger.error('Error en tarea de carpeta del trabajo', { codigo: clave, err: e });
  });
  colasPorTrabajo.set(clave, siguiente);
  tareas.add(siguiente);
  void siguiente.finally(() => {
    tareas.delete(siguiente);
    if (colasPorTrabajo.get(clave) === siguiente) colasPorTrabajo.delete(clave);
  });
}

export const esperarTareas = async () => { while (tareas.size) await Promise.all([...tareas]); };

/** Ruta de la carpeta del trabajo para abrirla en el Explorador (null si aún no tiene archivos). */
export async function carpetaParaElEquipo(c: Consulta, t: { codigo: string; titulo: string; area_id: number }) {
  const { almacen, raiz } = await ubicacion();
  const carpeta = await carpetaTrabajo(c, almacen.id, raiz, t);
  if (carpeta.nueva) return null;
  const base = raizParaElEquipo(almacen);
  const separador = base.includes('\\') ? '\\' : '/';
  return base.replace(/[\\/]+$/, '') + separador + carpeta.ruta.split('/').join(separador);
}

async function escribirLeeme(codigo: string) {
  const db = bd();
  const t = await T.buscarPorCodigo(db, codigo);
  if (!t) return;
  const { almacen, raiz } = await ubicacion();
  const carpeta = await carpetaTrabajo(db, almacen.id, raiz, t);
  if (carpeta.nueva) return;
  const lineas = [
    `${t.codigo} · ${t.titulo}`,
    '',
    `Área: ${t.area}`,
    `Flujo: ${t.plantilla}`,
    t.tipo_pieza ? `Tipo de pieza: ${t.tipo_pieza}` : null,
    `Responsable: ${t.responsable}`,
    t.equipo.length ? `También participan: ${t.equipo.join(', ')}` : null,
    t.ticket_codigo ? `Solicitud: ${t.ticket_codigo}` : null,
    t.fecha_compromiso ? `Fecha de compromiso: ${t.fecha_compromiso}` : null,
    `Estado: ${Trabajos.ESTADOS[t.estado]}`,
    '',
    'Esta carpeta la administra el Sistema de Marketing.',
    'No mueva, renombre ni borre nada aquí: copie lo que necesite a otra carpeta.',
    'Para subir archivos, arrástrelos a la etapa del trabajo en el sistema.',
    '',
    `Actualizado: ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}`,
  ].filter(l => l !== null);
  await fs.writeFile(path.join(rutaAbsoluta(raiz, carpeta.ruta), 'LEEME.txt'), '\uFEFF' + lineas.join('\r\n') + '\r\n', 'utf8');
}

/** Deja en FINAL una copia de la versión aprobada, con el nombre del trabajo. */
async function copiarFinal(codigo: string) {
  const db = bd();
  const t = await T.buscarPorCodigo(db, codigo);
  if (!t) return;
  const { almacen, raiz } = await ubicacion();
  const carpeta = await carpetaTrabajo(db, almacen.id, raiz, t);
  if (carpeta.nueva) return;
  const dirFinal = rutaAbsoluta(raiz, `${carpeta.ruta}/FINAL`);
  // FINAL siempre refleja la versión aprobada vigente; los originales siguen en su carpeta de versión
  for (const viejo of await fs.readdir(dirFinal).catch(() => [] as string[])) await fs.unlink(path.join(dirFinal, viejo)).catch(() => {});
  const archivos = t.version_final_id ? await A.rutasDeVersion(db, t.version_final_id) : [];
  if (archivos.length) {
    await fs.mkdir(dirFinal, { recursive: true });
    const corto = carpeta.ruta.split('/')[2].slice(t.codigo.length + 1);
    for (const [i, a] of archivos.entries()) {
      const nombre = `${t.codigo}_FINAL_${corto}${archivos.length > 1 ? `_${i + 1}` : ''}${a.extension ? `.${a.extension}` : ''}`;
      await fs.copyFile(rutaAbsoluta(raiz, a.ruta_relativa), path.join(dirFinal, nombre));
    }
  }
  await escribirLeeme(codigo);
}

/** Tras aprobarse (o deshacerse/descartarse) la versión final: actualiza FINAL y el LEEME sin demorar la respuesta. */
export const actualizarFinal = (codigo: string) => programarPorTrabajo(codigo, () => copiarFinal(codigo));
