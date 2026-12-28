import { env } from './config/env.js';
import { bd, cerrarBD, iniciarBD } from './config/db.js';
import { instalarBaseDatos } from './config/instalacion.js';
import { crearApp } from './app.js';
import { esperarTareas, limpiarSubidasAbandonadas } from './services/archivo.service.js';
import * as Sesion from './models/sesion.model.js';
import { logger } from './utils/logger.js';
import { ipDeRed } from './utils/direccion.js';

process.on('unhandledRejection', err => logger.error('Promesa rechazada sin capturar', { err }));
process.on('uncaughtException', err => {
  logger.error('Excepción no capturada', { err });
  process.exit(1);
});

const db = await iniciarBD();
if (db.tipo === 'local') {
  logger.info('Usando base local de desarrollo (datos_locales/). Para PostgreSQL, complete DATABASE_URL en .env');
  await instalarBaseDatos(db, m => logger.info(m));
}
if (env.esProduccion && !env.redInterna.length) {
  logger.warn('RED_INTERNA está vacía en producción: el formulario público acepta solicitudes desde cualquier IP.');
}

const servidor = crearApp().listen(env.puerto, () => {
  const ip = ipDeRed();
  logger.info('Sistema de Marketing iniciado', {
    url: `http://localhost:${env.puerto}`,
    ...(ip ? { enLaRed: `http://${ip}:${env.puerto}` } : {}),
    entorno: env.entorno,
    base: db.tipo,
  });
});

// Tareas periódicas: limpieza de subidas abandonadas, evidencias sueltas y sesiones vencidas
const mantenimiento = async () => {
  try {
    await limpiarSubidasAbandonadas();
  } catch (e) {
    logger.error('Error en limpieza de subidas abandonadas', { err: e });
  }
  try {
    const borradas = await Sesion.limpiarExpiradas(bd());
    if (borradas > 0) logger.info('Sesiones expiradas depuradas', { borradas });
  } catch (e) {
    logger.error('Error en limpieza de sesiones', { err: e });
  }
};
void mantenimiento();
setInterval(mantenimiento, 6 * 3600 * 1000).unref();

let cerrando = false;
const cerrar = (senal: string) => {
  if (cerrando) return;
  cerrando = true;
  logger.info('Apagando servidor...', { senal });
  const forzar = setTimeout(() => {
    logger.warn('Cierre forzado por tiempo agotado');
    process.exit(1);
  }, 15_000);
  forzar.unref();

  servidor.close(async () => {
    try {
      await esperarTareas();
      await cerrarBD();
      logger.info('Servidor apagado correctamente');
      process.exit(0);
    } catch (e) {
      logger.error('Error durante el cierre', { err: e });
      process.exit(1);
    }
  });
  servidor.closeIdleConnections?.();
};
process.on('SIGINT', () => cerrar('SIGINT'));
process.on('SIGTERM', () => cerrar('SIGTERM'));
