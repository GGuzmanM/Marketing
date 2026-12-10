import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { cerrarBD, iniciarBD, bd } from '../src/config/db.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';

let app: ReturnType<typeof crearApp>;
let clave = '';
let claveLider = '';

beforeAll(async () => {
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();
  clave = (await crearUsuario({ usuario: 'admin', nombres: 'Admin', apellidos: 'TI', areaCodigo: 'TI', roles: ['admin_ti'] })).contrasenaTemporal;
  claveLider = (await crearUsuario({ usuario: 'lizet', nombres: 'Lizet', apellidos: 'Díaz', areaCodigo: 'MKT_AV', roles: ['lider_av'] })).contrasenaTemporal;
  await crearUsuario({ usuario: 'compras', nombres: 'Renzo', areaCodigo: 'COMP', roles: ['compras'] });
});

afterAll(cerrarBD);

const entrar = async (usuario: string, contrasena: string) => {
  const agente = request.agent(app);
  const r = await agente.post('/api/auth/login').send({ usuario, contrasena });
  return { agente, r };
};

describe('salud', () => {
  it('responde con la base conectada', async () => {
    const r = await request(app).get('/api/salud');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, base: 'local' });
  });
});

describe('formulario público de solicitudes', () => {
  let codigo = '';

  it('entrega los catálogos sin las áreas de Marketing', async () => {
    const r = await request(app).get('/api/publico/catalogos');
    expect(r.status).toBe(200);
    expect(r.body.areas.some((a: { codigo: string }) => a.codigo === 'MKT')).toBe(false);
    expect(r.body.sedes.length).toBe(7);
  });

  it('crea una solicitud y devuelve su código', async () => {
    const areas = (await request(app).get('/api/publico/catalogos')).body.areas;
    const ti = areas.find((a: { codigo: string }) => a.codigo === 'TI');
    const r = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Persona de prueba', areaId: ti.id,
      titulo: 'Banner para la intranet', descripcion: 'Necesitamos un banner para la página interna.',
    });
    expect(r.status).toBe(201);
    expect(r.body.codigo).toMatch(/^TK-\d{4}-\d{5}$/);
    codigo = r.body.codigo;
  });

  it('el enlace de seguimiento no sale con localhost', async () => {
    const areas = (await request(app).get('/api/publico/catalogos')).body.areas;
    const pedido = {
      solicitanteNombre: 'Persona de prueba', areaId: areas.find((a: { codigo: string }) => a.codigo === 'TI').id,
      titulo: 'Afiche para la sala', descripcion: 'Necesitamos un afiche para la sala de espera.',
    };
    // Entró por localhost (la PC servidor): se le da la dirección de red, nunca localhost
    const local = await request(app).post('/api/publico/solicitudes').set('Host', 'localhost:5173').send(pedido);
    expect(local.status).toBe(201);
    if (local.body.direccion !== null) expect(local.body.direccion).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:\d+$/);
    // Entró por la dirección de red: el enlace usa esa misma dirección
    const red = await request(app).post('/api/publico/solicitudes').set('Host', '192.168.0.203:3000').send(pedido);
    expect(red.status).toBe(201);
    expect(red.body.direccion).toBeNull();
  });

  it('pide motivo si es urgente y sede si es Recepción', async () => {
    const areas = (await request(app).get('/api/publico/catalogos')).body.areas;
    const rec = areas.find((a: { codigo: string }) => a.codigo === 'REC');
    const base = { solicitanteNombre: 'Recepción Lince', areaId: rec.id, titulo: 'Afiche de horario', descripcion: 'Afiche con el horario de atención.' };
    expect((await request(app).post('/api/publico/solicitudes').send(base)).body.mensaje).toMatch(/sede/);
    const r = await request(app).post('/api/publico/solicitudes').send({ ...base, sedeId: 1, prioridad: 'urgente' });
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toMatch(/urgente/);
  });

  it('permite consultar el estado con el código', async () => {
    const r = await request(app).get(`/api/publico/solicitudes/${codigo}`);
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('por_aprobar');
    expect(r.body.estadoNombre).toBe('Por aprobar');
    expect(r.body).not.toHaveProperty('solicitante_nombre');
  });

  it('registra el alta en la auditoría y en la línea de tiempo', async () => {
    const aud = await bd().query(`select count(*)::int as n from aud.registro_cambio where tabla = 'ticket'`);
    const hist = await bd().query(`select count(*)::int as n from flujo.historial_estado where entidad = 'ticket'`);
    expect(aud.rows[0].n).toBeGreaterThan(0);
    expect(hist.rows[0].n).toBeGreaterThan(0);
  });
});

describe('sesión y permisos', () => {
  it('rechaza una contraseña incorrecta sin decir si el usuario existe', async () => {
    const a = await request(app).post('/api/auth/login').send({ usuario: 'admin', contrasena: 'mala' });
    const b = await request(app).post('/api/auth/login').send({ usuario: 'nadie', contrasena: 'mala' });
    expect(a.status).toBe(401);
    expect(a.body.mensaje).toBe(b.body.mensaje);
  });

  it('inicia sesión con cookie httpOnly y pide cambiar la contraseña temporal', async () => {
    const { r } = await entrar('admin', clave);
    expect(r.status).toBe(200);
    expect(r.headers['set-cookie'][0]).toMatch(/mkt_sesion=.*HttpOnly/);
    expect(r.body.usuario.debe_cambiar_contrasena).toBe(true);
    expect(r.body.usuario.permisos).toContain('usuario.gestionar');
  });

  it('cambia la contraseña y cierra la sesión', async () => {
    const { agente } = await entrar('admin', clave);
    const debil = await agente.post('/api/auth/cambiar-contrasena').send({ actual: clave, nueva: 'corta' });
    expect(debil.status).toBe(400);
    const ok = await agente.post('/api/auth/cambiar-contrasena').send({ actual: clave, nueva: 'NuevaClave2026' });
    expect(ok.status).toBe(200);
    expect((await agente.get('/api/auth/yo')).body.usuario.debe_cambiar_contrasena).toBe(false);
    await agente.post('/api/auth/logout');
    expect((await agente.get('/api/auth/yo')).status).toBe(401);
  });

  it('la bandeja de solicitudes exige sesión y permiso', async () => {
    expect((await request(app).get('/api/tickets')).status).toBe(401);
    const lider = (await entrar('lizet', claveLider)).agente;
    await lider.post('/api/auth/cambiar-contrasena').send({ actual: claveLider, nueva: 'ClaveLider2026' });
    await lider.post('/api/auth/login').send({ usuario: 'lizet', contrasena: 'ClaveLider2026' });
    const r = await lider.get('/api/tickets');
    expect(r.status).toBe(200);
    expect(r.body.tickets.length).toBeGreaterThan(0);
    const detalle = await lider.get(`/api/tickets/${r.body.tickets[0].codigo}`);
    expect(detalle.body.historial[0].estado_nuevo).toBe('por_aprobar');
  });

  it('bloquea la cuenta tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 4; i++) await request(app).post('/api/auth/login').send({ usuario: 'compras', contrasena: 'mala' });
    const quinto = await request(app).post('/api/auth/login').send({ usuario: 'compras', contrasena: 'mala' });
    expect(quinto.status).toBe(423);
    const eventos = await bd().query(`select count(*)::int as n from aud.evento_seguridad where tipo = 'bloqueo'`);
    expect(eventos.rows[0].n).toBe(1);
  });
});
