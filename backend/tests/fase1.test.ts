import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { cerrarBD, iniciarBD, bd } from '../src/config/db.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';
import { crearLista, ipPermitida } from '../src/middlewares/redInterna.js';

let app: ReturnType<typeof crearApp>;
const temporales: Record<string, string> = {};
const DEFINITIVA = 'ClaveSegura2026x';
const sesiones: Record<string, TestAgent> = {};
let areas: { id: number; codigo: string }[] = [];
let responsables: { id: number; nombre: string }[] = [];

const area = (codigo: string) => areas.find(a => a.codigo === codigo)!.id;

beforeAll(async () => {
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();
  const alta = async (usuario: string, nombres: string, areaCodigo: string, roles: string[]) => {
    temporales[usuario] = (await crearUsuario({ usuario, nombres, apellidos: 'Prueba', areaCodigo, roles })).contrasenaTemporal;
  };
  await alta('admin', 'Admin', 'TI', ['admin_ti']);
  await alta('gerente', 'Gerente', 'GER', ['gerencia']);
  await alta('coord', 'Coordinación', 'MKT', ['coordinador']);
  await alta('disena', 'Diseñadora', 'MKT_DIS', ['disenador']);
  await alta('practi', 'Practicante', 'MKT_AV', ['practicante']);
  await alta('control', 'Controller', 'CONT', ['controller']);
  for (const u of Object.keys(temporales)) sesiones[u] = await entrarListo(u);
  const cat = (await sesiones.coord.get('/api/catalogos')).body;
  areas = cat.areas;
  responsables = cat.responsables;
});

afterAll(cerrarBD);

/** Inicia sesión y cambia la contraseña temporal (obligatorio antes de usar el sistema). */
async function entrarListo(usuario: string) {
  const agente = request.agent(app);
  await agente.post('/api/auth/login').send({ usuario, contrasena: temporales[usuario] });
  await agente.post('/api/auth/cambiar-contrasena').send({ actual: temporales[usuario], nueva: DEFINITIVA });
  await agente.post('/api/auth/login').send({ usuario, contrasena: DEFINITIVA });
  return agente;
}

async function solicitudPublica(titulo = 'Afiche para campaña interna') {
  const r = await request(app).post('/api/publico/solicitudes').send({
    solicitanteNombre: 'Solicitante de prueba', areaId: area('CONT'),
    titulo, descripcion: 'Necesitamos un afiche para la campaña interna de fin de año.',
  });
  expect(r.status).toBe(201);
  return r.body as { codigo: string; clave: string };
}

const accion = (u: string, codigo: string, nombre: string, datos: object = {}) =>
  sesiones[u].post(`/api/tickets/${codigo}/acciones/${nombre}`).send(datos);

describe('contraseña temporal', () => {
  it('no deja usar el sistema hasta cambiarla, también desde el servidor', async () => {
    const t = (await crearUsuario({ usuario: 'nuevo', nombres: 'Nuevo', roles: ['controller'] })).contrasenaTemporal;
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ usuario: 'nuevo', contrasena: t });
    const r = await agente.get('/api/tickets');
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('debe_cambiar_contrasena');
    expect((await agente.get('/api/auth/yo')).status).toBe(200);
  });
});

describe('formulario público', () => {
  it('entrega código y clave de validación; la clave no se guarda tal cual', async () => {
    const { codigo, clave } = await solicitudPublica();
    expect(clave.length).toBeGreaterThan(20);
    const fila = await bd().query<{ clave_validacion_hash: string }>(
      'select clave_validacion_hash from tic.ticket where codigo = $1', [codigo]);
    expect(fila.rows[0].clave_validacion_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(fila.rows[0].clave_validacion_hash).not.toBe(clave);
  });

  it('rechaza envíos automáticos (campo trampa)', async () => {
    const r = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Robot', areaId: area('CONT'), titulo: 'Spam spam', descripcion: 'Contenido automático no deseado.',
      sitioWeb: 'http://spam.example',
    });
    expect(r.status).toBe(400);
  });

  it('la restricción por red interna acepta solo los rangos configurados', () => {
    const lista = crearLista(['192.168.0.0/16', '10.0.0.0/8']);
    expect(ipPermitida(lista, '192.168.1.20')).toBe(true);
    expect(ipPermitida(lista, '::ffff:10.1.2.3')).toBe(true);
    expect(ipPermitida(lista, '200.48.1.1')).toBe(false);
    expect(ipPermitida(null, '200.48.1.1')).toBe(true);
  });
});

describe('ciclo completo de una solicitud', () => {
  let codigo = '';
  let clave = '';

  it('solo quien aprueba ve y puede usar "aprobar"', async () => {
    ({ codigo, clave } = await solicitudPublica('Banner para la web de prueba'));
    expect((await sesiones.gerente.get(`/api/tickets/${codigo}`)).body.acciones).toContain('aprobar');
    expect((await sesiones.practi.get(`/api/tickets/${codigo}`)).body.acciones).not.toContain('aprobar');
    expect((await accion('practi', codigo, 'aprobar', { areaDestinoId: area('MKT_DIS') })).status).toBe(403);
  });

  it('pedir información muestra el mensaje al solicitante', async () => {
    expect((await accion('coord', codigo, 'pedir_info', {})).status).toBe(400);
    expect((await accion('coord', codigo, 'pedir_info', { motivo: '¿Qué medidas necesita el banner?' })).status).toBe(200);
    const pub = (await request(app).get(`/api/publico/solicitudes/${codigo}`)).body;
    expect(pub.estado).toBe('requiere_info');
    expect(pub.mensaje).toBe('¿Qué medidas necesita el banner?');
    expect((await accion('coord', codigo, 'retomar', { motivo: 'Respondió: 1200x400' })).body.estado).toBe('por_aprobar');
  });

  it('aprobar exige el área que atiende y valida al responsable', async () => {
    expect((await accion('gerente', codigo, 'aprobar', {})).status).toBe(400);
    expect((await accion('gerente', codigo, 'aprobar', { areaDestinoId: area('CONT') })).status).toBe(400);
    const disena = responsables.find(p => p.nombre.startsWith('Diseñadora'))!;
    const r = await accion('gerente', codigo, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: disena.id });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('aprobado');
  });

  it('la persona responsable inicia y entrega', async () => {
    expect((await accion('practi', codigo, 'iniciar')).status).toBe(403);
    expect((await accion('disena', codigo, 'iniciar')).body.estado).toBe('en_produccion');
    expect((await accion('disena', codigo, 'entregar')).body.estado).toBe('por_validar');
  });

  it('el solicitante valida con su clave; "no conforme" vuelve a producción', async () => {
    const url = `/api/publico/solicitudes/${codigo}/validacion`;
    expect((await request(app).post(url).send({ clave: 'clave-equivocada-123', resultado: 'conforme' })).status).toBe(403);
    expect((await request(app).post(url).send({ clave, resultado: 'no_conforme' })).status).toBe(400);
    const r = await request(app).post(url).send({ clave, resultado: 'no_conforme', comentario: 'El logo se ve pequeño.' });
    expect(r.body.estado).toBe('en_produccion');
  });

  it('Marketing registra la conformidad recibida por WhatsApp y se cierra', async () => {
    await accion('disena', codigo, 'entregar');
    expect((await accion('coord', codigo, 'validar', { resultado: 'conforme' })).status).toBe(400);
    const r = await accion('coord', codigo, 'validar', { resultado: 'conforme', canal: 'whatsapp' });
    expect(r.body.estado).toBe('cerrado');
    const d = (await sesiones.coord.get(`/api/tickets/${codigo}`)).body;
    expect(d.resultado_cierre).toBe('conforme');
    expect(d.cerrado_en).toBeTruthy();
    expect(d.acciones).toEqual([]);
    const motivos = d.historial.map((h: { motivo: string | null }) => h.motivo).join(' | ');
    expect(motivos).toMatch(/medidas/);
    expect(motivos).toMatch(/logo se ve pequeño/);
    expect(motivos).toMatch(/WhatsApp/);
  });

  it('no permite saltarse estados', async () => {
    const r = await accion('gerente', codigo, 'aprobar', { areaDestinoId: area('MKT_DIS') });
    expect(r.status).toBe(409);
  });
});

describe('otros orígenes y cierres', () => {
  it('Marketing registra un pedido verbal de Gerencia', async () => {
    const r = await sesiones.coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Gerencia general', areaId: area('GER'),
      titulo: 'Video de aniversario', descripcion: 'Pedido en reunión: video corto por el aniversario.',
      prioridad: 'alta', areaDestinoId: area('MKT_AV'),
    });
    expect(r.status).toBe(201);
    const d = (await sesiones.coord.get(`/api/tickets/${r.body.codigo}`)).body;
    expect(d.origen).toBe('verbal');
    expect(d.historial[0].motivo).toMatch(/verbal/);
    expect((await sesiones.practi.post('/api/tickets').send({})).status).toBe(403);
  });

  it('marca duplicados y rechaza con motivo', async () => {
    const a = await solicitudPublica('Volante de horarios 1');
    const b = await solicitudPublica('Volante de horarios 2');
    expect((await accion('coord', b.codigo, 'duplicado', { codigoOriginal: b.codigo })).status).toBe(400);
    expect((await accion('coord', b.codigo, 'duplicado', { codigoOriginal: a.codigo })).body.estado).toBe('duplicado');
    expect((await accion('gerente', a.codigo, 'rechazar', {})).status).toBe(400);
    expect((await accion('gerente', a.codigo, 'rechazar', { motivo: 'Ya existe un volante vigente.' })).body.estado).toBe('rechazado');
    // El solicitante ve por qué se rechazó al consultar con su código
    expect((await request(app).get(`/api/publico/solicitudes/${a.codigo}`)).body).toMatchObject({ estado: 'rechazado', motivoCierre: 'Ya existe un volante vigente.' });
    expect((await request(app).get(`/api/publico/solicitudes/${b.codigo}`)).body.motivoCierre).toBeNull();
  });

  it('una delegación vigente permite aprobar en lugar del titular', async () => {
    const yo = (await sesiones.gerente.get('/api/auth/yo')).body.usuario;
    const disena = responsables.find(p => p.nombre.startsWith('Diseñadora'))!;
    // Nadie puede delegar aprobaciones de otra persona salvo TI
    expect((await sesiones.coord.post('/api/delegaciones').send({ titularId: yo.persona_id, delegadoId: disena.id })).status).toBe(403);
    const r = await sesiones.gerente.post('/api/delegaciones').send({ titularId: yo.persona_id, delegadoId: disena.id, alcance: 'tickets', motivo: 'Vacaciones' });
    expect(r.status).toBe(201);
    const t = await solicitudPublica('Post de bienvenida');
    const ok = await accion('disena', t.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS') });
    expect(ok.status).toBe(200);
    const d = (await sesiones.disena.get(`/api/tickets/${t.codigo}`)).body;
    expect(d.historial.at(-1).motivo).toMatch(/por delegación de Gerente/);
    const decision = await bd().query<{ decision: string; delegacion_id: number | null }>(
      `select a.decision, a.delegacion_id from flujo.aprobacion a join tic.ticket t on t.id = a.ticket_id where t.codigo = $1`, [t.codigo]);
    expect(decision.rows).toEqual([{ decision: 'aprobado', delegacion_id: r.body.id }]);
    await sesiones.gerente.post(`/api/delegaciones/${r.body.id}/anular`).send({});
    const t2 = await solicitudPublica('Post de despedida');
    expect((await accion('disena', t2.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS') })).status).toBe(403);
  });
});

describe('administración de usuarios', () => {
  let personaId = 0;

  it('solo TI administra usuarios', async () => {
    expect((await sesiones.coord.get('/api/usuarios')).status).toBe(403);
    const r = await sesiones.admin.get('/api/usuarios');
    expect(r.status).toBe(200);
    expect(r.body.roles.length).toBe(9);
  });

  it('crea persona con cuenta y muestra la contraseña temporal una sola vez', async () => {
    const r = await sesiones.admin.post('/api/usuarios').send({
      nombres: 'Nueva', apellidos: 'Persona', correo: 'nueva.persona@ejemplo.test', areaId: area('MKT_AV'),
      cuenta: { usuario: 'nueva.persona', roles: ['realizador'] },
    });
    expect(r.status).toBe(201);
    expect(r.body.contrasenaTemporal).toBeTruthy();
    personaId = r.body.personaId;
    const d = (await sesiones.admin.get(`/api/usuarios/${personaId}`)).body;
    expect(d.roles[0].rol).toBe('realizador');
    expect(JSON.stringify(d)).not.toMatch(/hash_contrasena|\$2[aby]\$/);
    const repetido = await sesiones.admin.post('/api/usuarios').send({ nombres: 'Otra', cuenta: { usuario: 'nueva.persona', roles: ['realizador'] } });
    expect(repetido.status).toBe(409);
  });

  it('cambia roles y deja constancia en eventos de seguridad', async () => {
    const asig = await sesiones.admin.post(`/api/usuarios/${personaId}/roles`).send({ rol: 'coordinador', hasta: '2099-12-31', motivo: 'Reemplazo temporal' });
    expect(asig.status).toBe(201);
    await sesiones.admin.post(`/api/usuarios/${personaId}/roles/${asig.body.id}/retirar`).send({ motivo: 'Fin del reemplazo' });
    const d = (await sesiones.admin.get(`/api/usuarios/${personaId}`)).body;
    expect(d.roles.map((r: { rol: string }) => r.rol)).toEqual(['realizador']);
    const ev = await bd().query(`select tipo from aud.evento_seguridad where tipo in ('rol_asignado','rol_retirado') order by id`);
    expect(ev.rows.map(e => e.tipo)).toEqual(expect.arrayContaining(['rol_asignado', 'rol_retirado']));
  });

  it('no deja quitar el último Administrador TI ni desactivarse a sí mismo', async () => {
    const lista = (await sesiones.admin.get('/api/usuarios?texto=Admin')).body.personas;
    const yo = lista.find((p: { usuario: string }) => p.usuario === 'admin');
    const d = (await sesiones.admin.get(`/api/usuarios/${yo.id}`)).body;
    const r = await sesiones.admin.post(`/api/usuarios/${yo.id}/roles/${d.roles[0].id}/retirar`).send({});
    expect(r.status).toBe(409);
    expect((await sesiones.admin.post(`/api/usuarios/${yo.id}/cuenta/estado`).send({ activo: false })).status).toBe(400);
  });

  it('reiniciar contraseña o desactivar cierra las sesiones abiertas', async () => {
    const lista = (await sesiones.admin.get('/api/usuarios?texto=Practicante')).body.personas;
    const practi = lista[0];
    expect((await sesiones.practi.get('/api/tickets')).status).toBe(200);
    const r = await sesiones.admin.post(`/api/usuarios/${practi.id}/reiniciar-contrasena`).send({});
    expect(r.body.contrasenaTemporal).toBeTruthy();
    expect((await sesiones.practi.get('/api/tickets')).status).toBe(401);
    await sesiones.admin.post(`/api/usuarios/${practi.id}/cuenta/estado`).send({ activo: false, motivo: 'Fin de prácticas' });
    const login = await request(app).post('/api/auth/login').send({ usuario: 'practi', contrasena: r.body.contrasenaTemporal });
    expect(login.status).toBe(401);
  });
});

describe('catálogos', () => {
  it('TI crea y desactiva; el equipo solo agrega lugares', async () => {
    const resumen = async () => (await sesiones.admin.get('/api/catalogos/admin')).body.catalogos
      .find((c: { clave: string }) => c.clave === 'sede') as { total: number; activos: number; editable: boolean };
    const antes = await resumen();
    expect(antes.editable).toBe(true);
    expect(antes.total).toBeGreaterThan(0);
    const sede = await sesiones.admin.post('/api/catalogos/admin/sede').send({ codigo: 'nueva_sede', nombre: 'Sede nueva', tipo: 'atencion' });
    expect(sede.status).toBe(201);
    expect(await resumen()).toMatchObject({ total: antes.total + 1, activos: antes.activos + 1 });
    expect((await sesiones.admin.post('/api/catalogos/admin/sede').send({ codigo: 'X Y', nombre: 'Mala', tipo: 'atencion' })).status).toBe(400);
    expect((await sesiones.admin.post('/api/catalogos/admin/sede').send({ codigo: 'OTRA', nombre: 'Otra', tipo: 'castillo' })).status).toBe(400);
    expect((await sesiones.disena.post('/api/catalogos/admin/sede').send({ codigo: 'SEDE2', nombre: 'Sede 2', tipo: 'taller' })).status).toBe(403);
    expect((await sesiones.disena.post('/api/catalogos/admin/lugar').send({ nombre: 'Parque Kennedy', distrito: 'Miraflores' })).status).toBe(201);
    expect((await sesiones.disena.put(`/api/catalogos/admin/sede/${sede.body.id}`).send({ activo: false })).status).toBe(403);
    expect((await sesiones.admin.put(`/api/catalogos/admin/sede/${sede.body.id}`).send({ activo: false })).status).toBe(200);
    expect(await resumen()).toMatchObject({ total: antes.total + 1, activos: antes.activos });
    const publicas = (await request(app).get('/api/publico/catalogos')).body.sedes;
    expect(publicas.some((s: { codigo: string }) => s.codigo === 'NUEVA_SEDE')).toBe(false);
    expect((await sesiones.admin.get('/api/catalogos/admin/tabla_inventada')).status).toBe(404);
  });
});

describe('auditoría', () => {
  it('el Controller consulta cambios y eventos; el resto no', async () => {
    expect((await sesiones.disena.get('/api/auditoria/cambios')).status).toBe(403);
    const r = await sesiones.control.get('/api/auditoria/cambios?tabla=tic.ticket');
    expect(r.status).toBe(200);
    expect(r.body.registros.length).toBeGreaterThan(0);
    expect(r.body.registros[0].tabla).toBe('tic.ticket');
    const ev = await sesiones.control.get('/api/auditoria/eventos?tipo=reseteo_contrasena');
    expect(ev.body.registros.length).toBe(1);
    const op = (await sesiones.control.get('/api/auditoria/opciones')).body;
    expect(op.tablas).toContain('seg.usuario');
  });
});
