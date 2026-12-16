import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Raíz del proyecto (src/config -> src -> backend -> raíz; igual desde dist/config)
export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const archivoEnv = path.join(RAIZ, '.env');
if (existsSync(archivoEnv) && !process.env.VITEST) process.loadEnvFile(archivoEnv);

const entorno = process.env.NODE_ENV ?? 'development';

function enteroEnv(nombre: string, defecto: number, min: number, max: number) {
  const crudo = process.env[nombre];
  if (crudo === undefined || crudo === '') return defecto;
  const n = Number(crudo);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Variable de entorno inválida: ${nombre}="${crudo}" (esperado entero entre ${min} y ${max}).`);
  }
  return n;
}

export const env = {
  entorno,
  esProduccion: entorno === 'production',
  puerto: enteroEnv('PUERTO', 3000, 1, 65535),
  databaseUrl: (process.env.DATABASE_URL ?? '').trim(),
  // Base local embebida (solo desarrollo y pruebas). 'memory://' = en memoria
  dbLocalDir: process.env.DB_LOCAL_DIR ?? path.join(RAIZ, 'datos_locales', 'pg'),
  cookieSegura: process.env.COOKIE_SEGURA === 'true',
  trustProxy: enteroEnv('TRUST_PROXY', 0, 0, 10),
  // Dirección con la que la gente abre el sistema (ej. http://192.168.0.203:3000). Vacío = se deduce sola
  urlPublica: (process.env.URL_PUBLICA ?? '').trim().replace(/\/+$/, ''),
  // Rangos de la red de la empresa que pueden usar el formulario sin sesión (vacío = todos)
  redInterna: (process.env.RED_INTERNA ?? '').split(',').map(r => r.trim()).filter(Boolean),
  // Dónde está, vista desde este servidor, la carpeta "Sistema" de la NAS (ej. \\192.168.0.100\mktg\Sistema).
  // Vacío: en producción se usa la ruta del almacén activo (dam.almacen); en desarrollo, una carpeta local.
  archivosDir: (process.env.ARCHIVOS_DIR ?? '').trim(),
  dirArchivosLocal: path.join(RAIZ, 'datos_locales', 'archivos'),
  dirFrontend: path.join(RAIZ, 'frontend', 'dist'),
  dirBaseDatos: path.join(RAIZ, 'database'),
};

if (env.esProduccion && !env.databaseUrl) {
  throw new Error('Falta DATABASE_URL: en producción el sistema necesita PostgreSQL.');
}
