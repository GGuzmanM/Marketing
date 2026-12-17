import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { rutasApi } from './routes/index.js';
import { cargarSesion } from './middlewares/sesion.js';
import { manejarErrores, rutaNoEncontrada } from './middlewares/errores.js';
import { invalido, prohibido } from './utils/errores.js';
import { logger } from './utils/logger.js';
import { limpiarIp, traeNulo } from './utils/validacion.js';

const METODOS_MUTANTES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function parsearUrl(valor: string, permitirSinEsquema = false): URL | null {
  try {
    const tieneEsquema = /^https?:\/\//i.test(valor);
    if (!tieneEsquema && !permitirSinEsquema) return null;
    return new URL(tieneEsquema ? valor : `http://${valor}`);
  } catch {
    return null;
  }
}

const urlPublica = env.urlPublica ? parsearUrl(env.urlPublica, true) : null;

/** Verifica que las peticiones con cambios provengan del mismo origen cuando el navegador envía la cabecera Origin (protección CSRF). */
function verificarOrigen(req: Request, _res: Response, next: NextFunction) {
  if (!METODOS_MUTANTES.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();

  const origenUrl = parsearUrl(origin);
  if (!origenUrl) throw prohibido('Origen de solicitud no válido.');

  const origenHost = origenUrl.host.toLowerCase();
  const origenHostname = origenUrl.hostname.toLowerCase();
  const forwardedHost = env.trustProxy > 0
    ? (req.get('x-forwarded-host') ?? '').split(',')[0].trim().toLowerCase()
    : '';
  const hostActual = forwardedHost || (req.get('host') ?? '').split(',')[0].trim().toLowerCase();
  const hostPublico = urlPublica?.host.toLowerCase() ?? '';

  if (!hostActual) {
    logger.warn('Solicitud rechazada por falta de cabecera Host', { reqId: req.id, origin, ruta: req.originalUrl });
    throw prohibido('Origen de solicitud no permitido.');
  }
  if (origenHost === hostActual || (hostPublico && origenHost === hostPublico)) {
    return next();
  }

  // En desarrollo Vite (puerto 5173) reenvía /api hacia el backend (puerto 3000): mismo equipo / loopback
  if (!env.esProduccion) {
    const hostnameActual = parsearUrl(hostActual, true)?.hostname.toLowerCase() ?? '';
    const hostnamePublico = urlPublica?.hostname.toLowerCase() ?? '';
    if (
      origenHostname === hostnameActual
      || (hostnamePublico && origenHostname === hostnamePublico)
      || (LOOPBACK.has(origenHostname) && LOOPBACK.has(hostnameActual))
    ) {
      return next();
    }
  }

  logger.warn('Solicitud rechazada por origen cruzado (CSRF)', { reqId: req.id, origin, hostActual, ruta: req.originalUrl });
  throw prohibido('Origen de solicitud no permitido.');
}

/** Asigna un identificador único a cada petición y registra tiempo y estado en el log estructurado. */
function registrarPeticiones(req: Request, res: Response, next: NextFunction) {
  const id = randomUUID().slice(0, 8);
  req.id = id;
  res.setHeader('X-Request-Id', id);
  const inicio = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    const datos = {
      reqId: id, metodo: req.method, ruta: req.originalUrl,
      status: res.statusCode, ms: Math.round(ms * 10) / 10,
      usuarioId: req.usuario?.id, ip: limpiarIp(req.ip),
    };
    if (res.statusCode >= 500) logger.error('HTTP 5xx', datos);
    else if (res.statusCode >= 400) logger.warn('HTTP 4xx', datos);
    else if (req.originalUrl.startsWith('/api') && !req.originalUrl.endsWith('/miniatura') && req.originalUrl !== '/api/salud') {
      logger.info('HTTP', datos);
    }
  });
  next();
}

export function crearApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  // Sin HTTPS (red interna por http://IP:3000) no se le puede pedir al navegador que pase todo a https:
  // intentaría cargar las pantallas por https, no las encontraría y la página quedaría en blanco.
  // Con HTTPS delante (COOKIE_SEGURA=true) se dejan las dos protecciones.
  const conHttps = env.cookieSegura;
  app.use(helmet({
    contentSecurityPolicy: { directives: conHttps ? {} : { upgradeInsecureRequests: null } },
    strictTransportSecurity: conHttps,
    // Estas dos el navegador solo las acepta con HTTPS; sin él solo dejan avisos en la consola
    crossOriginOpenerPolicy: conHttps,
    originAgentCluster: conHttps,
  }));
  app.use(registrarPeticiones);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', verificarOrigen);
  // El carácter nulo no se puede guardar en la base: se rechaza antes de llegar a ella
  app.use('/api', (req, _res, next) => {
    if (req.path.includes('\u0000') || traeNulo(req.body) || traeNulo(req.query)) {
      throw invalido('El texto enviado contiene caracteres no permitidos.');
    }
    next();
  });

  app.use('/api', cargarSesion, rutasApi);
  app.use('/api', rutaNoEncontrada);

  // En producción el mismo servidor entrega las pantallas ya compiladas
  if (existsSync(env.dirFrontend)) {
    app.use('/assets', express.static(path.join(env.dirFrontend, 'assets'), { maxAge: '365d', immutable: true }));
    app.use(express.static(env.dirFrontend, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(env.dirFrontend, 'index.html'));
    });
  }

  app.use(manejarErrores);
  return app;
}
