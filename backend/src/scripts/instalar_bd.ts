/**
 * Crea la estructura de la base (si está vacía) y aplica las migraciones pendientes.
 * Uso: npm run db:instalar
 */
import { cerrarBD, iniciarBD } from '../config/db.js';
import { instalarBaseDatos } from '../config/instalacion.js';

const db = await iniciarBD();
console.log(`Base: ${db.tipo === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : 'local de desarrollo (datos_locales/)'}`);
try {
  await instalarBaseDatos(db, console.log);
  console.log('Listo: la base está al día.');
} finally {
  await cerrarBD();
}
