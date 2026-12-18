/**
 * Ambiente de pruebas: una copia del sistema aparte para practicar y revisar cambios.
 * Tiene su propia base (datos_locales/pruebas/pg) y su propia carpeta de archivos
 * (datos_locales/pruebas/archivos). No toca la base real ni la NAS.
 *
 *   npm run pruebas                  abre el ambiente en http://localhost:3100
 *                                    (la primera vez crea las cuentas y carga los datos de prueba)
 *   npm run pruebas -- --reiniciar   borra lo de pruebas y lo carga de nuevo desde cero
 *
 * Las cuentas y la contraseña de prueba quedan en datos_locales/pruebas/ACCESOS.txt.
 * Solo se puede abrir desde esta misma PC.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CARPETA = path.join(RAIZ, 'datos_locales', 'pruebas');
const PUERTO = Number(process.env.PUERTO_PRUEBAS ?? 3100);
const BASE = `http://localhost:${PUERTO}`;

// Antes de leer la configuración: este ambiente nunca usa la base real ni la NAS
process.env.DATABASE_URL = '';
process.env.DB_LOCAL_DIR = path.join(CARPETA, 'pg');
process.env.ARCHIVOS_DIR = path.join(CARPETA, 'archivos');
process.env.PUERTO = String(PUERTO);
process.env.NODE_ENV = 'development';
process.env.RED_INTERNA = '';
process.env.URL_PUBLICA = BASE;
process.env.COOKIE_SEGURA = 'false';
process.env.TRUST_PROXY = '0';

const salir = (mensaje: string): never => { console.error(`\n${mensaje}\n`); process.exit(1); };

if (process.argv.includes('--reiniciar')) {
  if (!CARPETA.endsWith(path.join('datos_locales', 'pruebas'))) salir('La carpeta de pruebas no es la esperada: no se borra nada.');
  rmSync(CARPETA, { recursive: true, force: true });
  console.log('Se borraron los datos de prueba anteriores.');
}
mkdirSync(CARPETA, { recursive: true });

const { env } = await import('../config/env.js');
const { bd, cerrarBD, iniciarBD } = await import('../config/db.js');
if (env.databaseUrl || env.puerto !== PUERTO || !env.dbLocalDir.startsWith(CARPETA) || !env.archivosDir.startsWith(CARPETA)) {
  salir('El ambiente de pruebas no pudo aislarse de la configuración real: no se inicia.');
}
const db = await iniciarBD();
if (db.tipo !== 'local') salir('El ambiente de pruebas solo funciona con su base local: no se inicia.');

const { instalarBaseDatos } = await import('../config/instalacion.js');
await instalarBaseDatos(db);
// La ficha de cada trabajo muestra su carpeta: aquí debe ser la de pruebas, no la de la NAS
await db.query(`update dam.almacen set ruta_base = $1 where codigo = 'NAS_MKT' and ruta_base <> $1`, [env.archivosDir]);
const { crearApp } = await import('../app.js');
const { crearUsuario } = await import('../services/usuario.service.js');
const { esperarTareas } = await import('../services/archivo.service.js');
const { Agente, CUENTAS, cargarDatosPrueba } = await import('./datos_prueba.js');

const nueva = (await db.query<{ n: number }>('select count(*)::int as n from seg.usuario')).rows[0].n === 0;
const temporales = new Map<string, string>();
if (nueva) {
  for (const c of CUENTAS) {
    const { contrasenaTemporal } = await crearUsuario({ usuario: c.usuario, nombres: c.nombres, apellidos: c.apellidos, areaCodigo: c.areaCodigo, roles: c.roles });
    temporales.set(c.usuario, contrasenaTemporal);
  }
}

const servidor = crearApp().listen(PUERTO, '127.0.0.1', async () => {
  try {
    if (nueva) await preparar();
    console.log(`\nAmbiente de pruebas listo: ${BASE}`);
    console.log(`Cuentas y contraseña de prueba: ${path.join(CARPETA, 'ACCESOS.txt')}`);
    if (!existsSync(env.dirFrontend)) console.log('Aviso: faltan las pantallas compiladas. Ejecute antes "npm run build -w frontend".');
    console.log('Para apagarlo: Ctrl+C en esta ventana.\n');
  } catch (e) {
    console.error('No se pudieron cargar los datos de prueba:', e);
    process.exit(1);
  }
});
servidor.on('error', (e: NodeJS.ErrnoException) =>
  salir(e.code === 'EADDRINUSE' ? `El puerto ${PUERTO} ya está en uso: el ambiente de pruebas ya está abierto en otra ventana.` : `No se pudo abrir el puerto ${PUERTO}: ${e.message}`));

/** Primera vez: deja las cuentas con su contraseña de prueba y recorre el sistema cargando datos. */
async function preparar() {
  const contrasena = `Prueba-${randomBytes(6).toString('base64url')}-26a`;
  for (const c of CUENTAS) {
    const a = new Agente(BASE);
    const temporal = temporales.get(c.usuario)!;
    const ingreso = await a.post('/auth/login', { usuario: c.usuario, contrasena: temporal });
    const cambio = await a.post('/auth/cambiar-contrasena', { actual: temporal, nueva: contrasena });
    if (ingreso.status !== 200 || cambio.status !== 200) throw new Error(`No se pudo preparar la cuenta ${c.usuario}: ${cambio.body?.mensaje ?? ingreso.body?.mensaje ?? ''}`);
  }
  console.log('Cargando datos de prueba (recorre el sistema como lo haría el equipo)...');
  const informe = await cargarDatosPrueba(BASE, contrasena);
  await esperarTareas();
  const archivos = await revisarArchivos();
  const fallidos = informe.pasos.filter(p => !p.ok);

  const lineas = [
    'AMBIENTE DE PRUEBAS · Sistema de Marketing',
    `Cargado el ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}`,
    '',
    `Dirección: ${BASE}   (solo desde esta PC, con "npm run pruebas" abierto)`,
    `Contraseña de todas las cuentas de prueba: ${contrasena}`,
    '',
    'CUENTAS',
    ...CUENTAS.map(c => `  ${c.usuario.padEnd(14)} ${c.papel}`),
    '',
    'ENLACES PERSONALES DE LOS SOLICITANTES (para probar "Consultar solicitud")',
    ...Object.values(informe.solicitudes).map(t => `  ${t.codigo}  ${t.esperado.padEnd(14)} ${t.titulo}\n      ${BASE}/consultar?codigo=${t.codigo}&clave=${encodeURIComponent(t.clave)}`),
    '',
    'TRABAJOS',
    ...Object.values(informe.trabajos).map(w => `  ${w.codigo}  ${w.esperado.padEnd(14)} ${w.titulo}`),
    '',
    'Estos datos son ficticios y solo existen en este ambiente. La base real y la NAS no se tocan.',
  ];
  writeFileSync(path.join(CARPETA, 'ACCESOS.txt'), lineas.join('\r\n') + '\r\n', 'utf8');

  const resumen = [
    'INFORME DE LA CARGA DE PRUEBA',
    `${informe.pasos.length - fallidos.length} de ${informe.pasos.length} pasos correctos`,
    '',
    ...informe.pasos.map(p => `${p.ok ? 'OK   ' : 'FALLÓ'} ${p.texto}${p.detalle ? `\r\n        ${p.detalle}` : ''}`),
    '',
    `ARCHIVOS: ${archivos.total} registrados · ${archivos.bien} íntegros en su carpeta · ${archivos.papelera} en la papelera · ${archivos.mal.length} con problema`,
    ...archivos.mal.map(m => `  PROBLEMA: ${m}`),
    '',
    `AUDITORÍA: ${archivos.auditoria} cambios registrados · ${archivos.historial} movimientos de estado`,
  ];
  writeFileSync(path.join(CARPETA, 'INFORME.txt'), resumen.join('\r\n') + '\r\n', 'utf8');
  console.log(`\n${resumen[1]} · ${archivos.bien} archivos íntegros, ${archivos.mal.length} con problema.`);
  if (fallidos.length) console.log(`Revise ${path.join(CARPETA, 'INFORME.txt')}: hay pasos que fallaron.`);
}

/** Cada archivo registrado debe estar en su carpeta, con el tamaño y la huella que guardó la base. */
async function revisarArchivos() {
  const { rows } = await bd().query<{ ruta_relativa: string; tamano_bytes: number; hash_sha256: string | null; estado: string; nombre_original: string }>(
    `select ruta_relativa, tamano_bytes, hash_sha256, estado, nombre_original from dam.archivo where estado in ('disponible', 'eliminado')`);
  const mal: string[] = [];
  let bien = 0;
  let papelera = 0;
  for (const a of rows) {
    const ruta = path.join(env.archivosDir, ...a.ruta_relativa.split('/'));
    if (!existsSync(ruta)) { mal.push(`${a.nombre_original}: no está en ${a.ruta_relativa}`); continue; }
    if (statSync(ruta).size !== a.tamano_bytes) { mal.push(`${a.nombre_original}: el tamaño en disco no coincide`); continue; }
    if (a.hash_sha256 && createHash('sha256').update(readFileSync(ruta)).digest('hex') !== a.hash_sha256) { mal.push(`${a.nombre_original}: el contenido no coincide con su huella`); continue; }
    if (a.estado === 'eliminado') papelera++; else bien++;
  }
  const cuenta = async (tabla: string) => (await bd().query<{ n: number }>(`select count(*)::int as n from ${tabla}`)).rows[0].n;
  return { total: rows.length, bien, papelera, mal, auditoria: await cuenta('aud.registro_cambio'), historial: await cuenta('flujo.historial_estado') };
}

let cerrando = false;
const cerrar = () => {
  if (cerrando) return;
  cerrando = true;
  servidor.close(async () => { await esperarTareas().catch(() => {}); await cerrarBD().catch(() => {}); process.exit(0); });
  servidor.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
