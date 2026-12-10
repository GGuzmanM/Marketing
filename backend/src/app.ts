import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { rutasApi } from './routes/index.js';
import { cargarSesion } from './middlewares/sesion.js';
import { manejarErrores, rutaNoEncontrada } from './middlewares/errores.js';
import { invalido } from './utils/errores.js';
import { traeNulo } from './utils/validacion.js';

export function crearApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  // El carácter nulo no se puede guardar en la base: se rechaza antes de llegar a ella
  app.use('/api', (req, _res, next) => {
    if (traeNulo(req.body) || traeNulo(req.query)) throw invalido('El texto enviado contiene caracteres no permitidos.');
    next();
  });

  app.use('/api', cargarSesion, rutasApi);
  app.use('/api', rutaNoEncontrada);

  // En producción el mismo servidor entrega las pantallas ya compiladas
  if (existsSync(env.dirFrontend)) {
    app.use(express.static(env.dirFrontend, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(env.dirFrontend, 'index.html')));
  }

  app.use(manejarErrores);
  return app;
}
