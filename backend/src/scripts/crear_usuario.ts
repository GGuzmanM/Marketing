/**
 * Crea la cuenta de una persona del equipo, con su área y sus roles.
 * Uso:
 *   npm run db:crear-usuario -- --usuario ldiaz --nombres "Lizet" --apellidos "Díaz" --area MKT_AV --roles lider_av,realizador
 *
 * Muestra una contraseña temporal UNA sola vez, en esta ventana. Se entrega por separado
 * (no por chat ni por correo) y el sistema obliga a cambiarla en el primer ingreso.
 * No se guarda en ningún archivo.
 */
import net from 'node:net';
import { parseArgs } from 'node:util';
import { env } from '../config/env.js';
import { cerrarBD, iniciarBD } from '../config/db.js';
import { instalarBaseDatos } from '../config/instalacion.js';
import { crearUsuario } from '../services/usuario.service.js';

const { values } = parseArgs({
  options: {
    usuario: { type: 'string' },
    nombres: { type: 'string' },
    apellidos: { type: 'string', default: '' },
    correo: { type: 'string' },
    area: { type: 'string' },
    roles: { type: 'string' },
    motivo: { type: 'string' },
  },
});

const roles = (values.roles ?? '').split(',').map(r => r.trim()).filter(Boolean);
if (!values.usuario || !values.nombres || !values.area || !roles.length) {
  console.error('Faltan datos. Ejemplo:');
  console.error('  npm run db:crear-usuario -- --usuario ldiaz --nombres "Lizet" --apellidos "Díaz" --area MKT_AV --roles lider_av,realizador');
  process.exit(1);
}

/** ¿Hay algo escuchando en ese puerto de este equipo? */
const ocupado = (puerto: number) => new Promise<boolean>(resolver => {
  const prueba = net.connect({ host: '127.0.0.1', port: puerto });
  const terminar = (si: boolean) => { prueba.destroy(); resolver(si); };
  prueba.once('connect', () => terminar(true));
  prueba.once('error', () => terminar(false));
  prueba.setTimeout(800, () => terminar(false));
});

// La base local de desarrollo solo admite un programa a la vez: con el sistema abierto se dañaría
if (!env.databaseUrl && env.dbLocalDir !== 'memory://' && await ocupado(env.puerto)) {
  console.error(`El sistema está encendido en este equipo (puerto ${env.puerto}) y usa la base local de desarrollo.`);
  console.error('Deténgalo (Ctrl+C donde corre "npm run dev"), cree la cuenta y vuelva a encenderlo.');
  console.error('Otra opción, sin detener nada: entrar como Administrador TI a Usuarios > Nueva persona.');
  process.exit(1);
}

const db = await iniciarBD();
try {
  await instalarBaseDatos(db);
  const area = await db.query<{ nombre: string }>('select nombre from cat.area where codigo = $1 and activo', [values.area]);
  if (!area.rows.length) {
    const lista = await db.query<{ codigo: string; nombre: string }>('select codigo, nombre from cat.area where activo order by orden');
    throw new Error(`El área "${values.area}" no existe. Áreas: ${lista.rows.map(a => `${a.codigo} (${a.nombre})`).join(', ')}`);
  }
  const existentes = await db.query<{ codigo: string; nombre: string }>('select codigo, nombre from seg.rol where activo order by codigo');
  const desconocidos = roles.filter(r => !existentes.rows.some(e => e.codigo === r));
  if (desconocidos.length) {
    throw new Error(`No existe el rol "${desconocidos.join('", "')}". Roles: ${existentes.rows.map(e => e.codigo).join(', ')}`);
  }
  const repetido = await db.query('select 1 from seg.usuario where lower(usuario) = lower($1)', [values.usuario]);
  if (repetido.rows.length) throw new Error(`Ya existe una cuenta con el usuario "${values.usuario}".`);

  const { contrasenaTemporal } = await crearUsuario({
    usuario: values.usuario,
    nombres: values.nombres,
    apellidos: values.apellidos,
    correo: values.correo ?? null,
    areaCodigo: values.area,
    roles,
    motivo: values.motivo ?? 'Alta inicial del equipo',
  });
  console.log('\nCuenta creada.');
  console.log(`  Persona:              ${values.nombres} ${values.apellidos}`.trimEnd());
  console.log(`  Área:                 ${area.rows[0].nombre}`);
  console.log(`  Roles:                ${roles.map(r => existentes.rows.find(e => e.codigo === r)!.nombre).join(', ')}`);
  console.log(`  Usuario:              ${values.usuario}`);
  console.log(`  Contraseña temporal:  ${contrasenaTemporal}`);
  console.log('\nAnótela ahora: no se vuelve a mostrar. Se pedirá cambiarla al ingresar.\n');
} catch (e) {
  console.error('No se pudo crear la cuenta:', (e as Error).message);
  process.exitCode = 1;
} finally {
  await cerrarBD();
}
