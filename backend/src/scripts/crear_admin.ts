/**
 * Crea la primera cuenta de Administrador TI.
 * Uso: npm run db:crear-admin -- --usuario cguzman --nombres "Carlos" --apellidos "Guzmán"
 *
 * Muestra una contraseña temporal UNA sola vez. Se entrega por separado y el
 * sistema obliga a cambiarla en el primer ingreso. No se guarda en ningún archivo.
 */
import { parseArgs } from 'node:util';
import { cerrarBD, iniciarBD } from '../config/db.js';
import { instalarBaseDatos } from '../config/instalacion.js';
import { crearUsuario } from '../services/usuario.service.js';

const { values } = parseArgs({
  options: {
    usuario: { type: 'string' },
    nombres: { type: 'string' },
    apellidos: { type: 'string', default: '' },
    correo: { type: 'string' },
  },
});

if (!values.usuario || !values.nombres) {
  console.error('Faltan datos. Ejemplo: npm run db:crear-admin -- --usuario cguzman --nombres "Carlos" --apellidos "Guzmán"');
  process.exit(1);
}

const db = await iniciarBD();
try {
  await instalarBaseDatos(db, console.log);
  const { contrasenaTemporal } = await crearUsuario({
    usuario: values.usuario,
    nombres: values.nombres,
    apellidos: values.apellidos,
    correo: values.correo ?? null,
    areaCodigo: 'TI',
    roles: ['admin_ti'],
    motivo: 'Cuenta inicial de administración',
  });
  console.log('\nCuenta creada.');
  console.log(`  Usuario:              ${values.usuario}`);
  console.log(`  Contraseña temporal:  ${contrasenaTemporal}`);
  console.log('\nAnótela ahora: no se vuelve a mostrar. Se pedirá cambiarla al ingresar.\n');
} catch (e) {
  console.error('No se pudo crear la cuenta:', (e as Error).message);
  process.exitCode = 1;
} finally {
  await cerrarBD();
}
