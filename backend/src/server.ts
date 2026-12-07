import { env } from './config/env.js';
import { cerrarBD, iniciarBD } from './config/db.js';
import { instalarBaseDatos } from './config/instalacion.js';
import { crearApp } from './app.js';
import { limpiarSubidasAbandonadas } from './services/archivo.service.js';

const db = await iniciarBD();
if (db.tipo === 'local') {
  console.log('Usando base local de desarrollo (datos_locales/). Para PostgreSQL, complete DATABASE_URL en .env');
  await instalarBaseDatos(db, console.log);
}

const servidor = crearApp().listen(env.puerto, () => {
  console.log(`Sistema de Marketing en http://localhost:${env.puerto} (${env.entorno})`);
});

// Partes de subidas que nadie retomó: se borran al iniciar y luego cada 6 horas
const limpiar = () => limpiarSubidasAbandonadas().catch(e => console.error('[archivos] limpieza', e));
void limpiar();
setInterval(limpiar, 6 * 3600 * 1000).unref();

const cerrar = () => servidor.close(async () => { await cerrarBD(); process.exit(0); });
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
