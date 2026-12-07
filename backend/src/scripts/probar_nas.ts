/**
 * Comprueba que este servidor puede guardar archivos en la NAS.
 * Uso: npm run nas:probar
 * No pide ni guarda contraseñas: usa las credenciales que Windows ya tiene para la NAS.
 */
import { env } from '../config/env.js';
import { probarAlmacen } from '../utils/almacen.js';

const RUTA_DEL_PLAN = '\\\\192.168.0.100\\mktg\\Sistema';
const raiz = env.archivosDir || (env.esProduccion ? RUTA_DEL_PLAN : env.dirArchivosLocal);
/** Igual que el Explorador de Windows: 1 TB = 1024 GB. */
const tamano = (bytes: number) => {
  const enGb = bytes / 1024 ** 3;
  return (enGb >= 1024 ? `${(enGb / 1024).toFixed(2)} TB` : `${enGb.toFixed(1)} GB`).replace('.', ',');
};

console.log(`Carpeta de archivos: ${raiz}`);
if (!env.archivosDir && !env.esProduccion) {
  console.log('ARCHIVOS_DIR está vacío: en desarrollo se usa una carpeta de esta PC, no la NAS.');
  console.log(`Para guardar en la NAS, ponga en el .env:  ARCHIVOS_DIR=${RUTA_DEL_PLAN}`);
}

const estado = await probarAlmacen(raiz, 15_000);
if (estado.disponible) {
  console.log('\nCorrecto: el sistema puede crear y borrar archivos en esa carpeta.');
  if (estado.libreBytes !== null && estado.totalBytes) {
    const ocupado = estado.totalBytes - estado.libreBytes;
    console.log(`Espacio del volumen: ${tamano(estado.libreBytes)} libres de ${tamano(estado.totalBytes)}`);
    console.log(`Ocupado: ${tamano(ocupado)} (${Math.round((ocupado / estado.totalBytes) * 100)} %), contando todo lo que ya hay en la NAS.`);
  }
  process.exit(0);
}

const servidor = /^\\\\([^\\]+)\\/.exec(raiz)?.[1];
console.log(`\nNo se pudo escribir (${estado.codigoError ?? 'sin código'}).`);
console.log(estado.motivo);
if (servidor) {
  console.log('\nQué revisar, en este orden:');
  console.log(`  1. Que la NAS responda:            ping ${servidor}`);
  console.log(`  2. Que la carpeta abra en el Explorador de Windows con esta misma cuenta: ${raiz}`);
  console.log('  3. Si pide usuario y contraseña, guárdelos una sola vez (Windows los recuerda):');
  console.log(`       cmdkey /add:${servidor} /user:USUARIO_DE_LA_NAS /pass`);
  console.log('     Windows pedirá la contraseña en ese momento; no se escribe en ningún archivo.');
  console.log('  4. Que ese usuario de la NAS tenga permiso de lectura y escritura sobre la carpeta.');
  console.log('  5. Si el sistema corre como servicio de Windows, las credenciales deben guardarse con la cuenta del servicio.');
}
process.exit(1);
