import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { bd, cerrarBD, iniciarBD } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';
import { esperarTareas } from '../src/services/archivo.service.js';

const DEFINITIVA = 'ClaveSegura2026!';
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

let app: ReturnType<typeof crearApp>;
let dirTemp = '';
let admin: ReturnType<typeof request.agent>;
let gerente: ReturnType<typeof request.agent>;
let coord: ReturnType<typeof request.agent>;
let practi: ReturnType<typeof request.agent>;
let personaCoord = 0;
let personaPracti = 0;
let areaTI = 0;
let areaMktDis = 0;
let plantillaDis = 0;

async function crearYEntrar(usuario: string, nombres: string, areaCodigo: string, roles: string[]) {
  const { contrasenaTemporal } = await crearUsuario({ usuario, nombres, apellidos: 'Prueba', areaCodigo, roles });
  const ag = request.agent(app);
  const r = await ag.post('/api/auth/login').send({ usuario, contrasena: contrasenaTemporal });
  expect(r.status).toBe(200);
  const c = await ag.post('/api/auth/cambiar-contrasena').send({ actual: contrasenaTemporal, nueva: DEFINITIVA });
  expect(c.status).toBe(200);
  return { ag, personaId: r.body.usuario.persona_id as number, usuarioId: r.body.usuario.id as number };
}

beforeAll(async () => {
  dirTemp = mkdtempSync(path.join(os.tmpdir(), 'mkt-auditoria-'));
  env.archivosDir = dirTemp;
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();

  admin = (await crearYEntrar('admin_aud', 'Admin', 'TI', ['admin_ti'])).ag;
  const g = await crearYEntrar('gerente_aud', 'Gerente', 'GER', ['gerencia']);
  gerente = g.ag;
  const c = await crearYEntrar('coord_aud', 'Coord', 'MKT', ['coordinador']);
  coord = c.ag; personaCoord = c.personaId;
  const p = await crearYEntrar('practi_aud', 'Practi', 'MKT_DIS', ['practicante']);
  practi = p.ag; personaPracti = p.personaId;

  const cats = (await coord.get('/api/catalogos')).body;
  areaTI = cats.areas.find((a: any) => a.codigo === 'TI').id;
  areaMktDis = cats.areas.find((a: any) => a.codigo === 'MKT_DIS').id;
  const op = (await coord.get('/api/trabajos/opciones')).body;
  plantillaDis = (op.plantillas.find((x: any) => x.codigo === 'AV_PIEZA') ?? op.plantillas[0]).id;
});

afterAll(async () => {
  await esperarTareas();
  await cerrarBD();
  if (dirTemp) rmSync(dirTemp, { recursive: true, force: true });
});

describe('auditoría de seguridad, concurrencia y validaciones', () => {
  it('incluye X-Request-Id, rechaza origen cruzado (CSRF) y devuelve 413 en JSON > 1MB', async () => {
    const salud = await request(app).get('/api/salud');
    expect(salud.status).toBe(200);
    expect(salud.headers['x-request-id']).toMatch(/^[0-9a-f-]{8}$/i);

    const csrf = await coord.post('/api/tickets').set('Origin', 'http://sitio-externo.malicioso:9999').send({});
    expect(csrf.status).toBe(403);
    expect(csrf.body.mensaje).toBe('Origen de solicitud no permitido.');

    const origenInvalido = await coord.post('/api/tickets').set('Origin', 'null').send({});
    expect(origenInvalido.status).toBe(403);
    expect(origenInvalido.body.mensaje).toBe('Origen de solicitud no válido.');

    // En desarrollo permite proxy de Vite (puerto 5173 -> backend 3000) en localhost o mismo host LAN
    const devLocal = await request(app)
      .post('/api/auth/login')
      .set('Host', 'localhost:3000')
      .set('Origin', 'http://localhost:5173')
      .send({ usuario: 'coord_aud', contrasena: DEFINITIVA });
    expect(devLocal.status).toBe(200);

    const devLan = await request(app)
      .post('/api/auth/login')
      .set('Host', '192.168.0.203:3000')
      .set('Origin', 'http://192.168.0.203:5173')
      .send({ usuario: 'coord_aud', contrasena: DEFINITIVA });
    expect(devLan.status).toBe(200);

    const enorme = await coord.post('/api/tickets').send({ relleno: 'a'.repeat(1_200_000) });
    expect(enorme.status).toBe(413);
  });

  it('aud.fn_auditar omite clave_validacion_hash y registra acceso_denegado en 403', async () => {
    const r = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Rosa Lima', areaId: areaTI,
      titulo: 'Afiche de seguridad', descripcion: 'Necesitamos un afiche para validar la auditoría.',
    });
    expect(r.status).toBe(201);

    const cambios = await bd().query<{ datos_despues: Record<string, unknown> }>(
      `select datos_despues from aud.registro_cambio where esquema = 'tic' and tabla = 'ticket' order by id desc limit 1`,
    );
    expect(cambios.rows[0]?.datos_despues).not.toHaveProperty('clave_validacion_hash');

    // Intento sin permiso -> 403 + evento acceso_denegado
    const denegado = await practi.get('/api/usuarios');
    expect(denegado.status).toBe(403);
    // El evento se escribe de forma asíncrona sin bloquear la respuesta
    await new Promise(res => setTimeout(res, 60));
    const ev = await bd().query(
      `select 1 from aud.evento_seguridad where tipo = 'acceso_denegado' and detalle->>'ruta' = '/api/usuarios' limit 1`,
    );
    expect(ev.rows.length).toBe(1);
  });

  it('después de vencer un bloqueo temporal, un error reinicia intentos_fallidos a 1 sin re-bloquear', async () => {
    const u = await crearYEntrar('bloqueo_aud', 'Bloqueo', 'MKT_DIS', ['practicante']);
    await bd().query(
      `update seg.usuario set intentos_fallidos = 5, bloqueado_hasta = now() - interval '1 minute' where id = $1`,
      [u.usuarioId],
    );
    const intento = await request(app).post('/api/auth/login').send({ usuario: 'bloqueo_aud', contrasena: 'mal' });
    expect(intento.status).toBe(401);
    const fila = await bd().query<{ intentos_fallidos: number; bloqueado_hasta: Date | null }>(
      'select intentos_fallidos, bloqueado_hasta from seg.usuario where id = $1', [u.usuarioId],
    );
    expect(fila.rows[0].intentos_fallidos).toBe(1);
    expect(fila.rows[0].bloqueado_hasta).toBeNull();
  });

  it('no permite quitar confidencial a un trabajo vinculado a una solicitud confidencial', async () => {
    const tk = (await coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Gerencia', areaId: areaTI,
      titulo: 'Campaña secreta', descripcion: 'Campaña confidencial de lanzamiento.', confidencial: true,
    })).body.codigo;
    expect((await gerente.post(`/api/tickets/${tk}/acciones/aprobar`).send({ areaDestinoId: areaMktDis })).status).toBe(200);
    const tr = (await coord.post('/api/trabajos').send({
      plantillaId: plantillaDis, ticketCodigo: tk, titulo: 'Arte secreto', responsablePersonaId: personaCoord,
    })).body.codigo;
    const quitar = await coord.put(`/api/trabajos/${tr}`).send({ confidencial: false });
    expect(quitar.status).toBe(409);
  });

  it('subidas concurrentes con el mismo nombre no se sobrescriben y duplicadoDe no filtra trabajos confidenciales', async () => {
    // 1. Trabajo confidencial con PNG_1X1 (solo coord participa)
    const trConf = (await coord.post('/api/trabajos').send({
      plantillaId: plantillaDis, titulo: 'Proyecto confidencial X', responsablePersonaId: personaCoord, confidencial: true,
    })).body.codigo;
    await coord.post(`/api/trabajos/${trConf}/acciones/iniciar`).send({});
    const vConf = (await coord.get(`/api/trabajos/${trConf}`)).body.etapas[0].versiones[0].id;
    const sConf = (await coord.post('/api/archivos/subidas').send({
      nombre: 'secreto.png', tamano: PNG_1X1.length, destino: { tipo: 'version', trabajo: trConf, versionId: vConf },
    })).body.uuid;
    await coord.put(`/api/archivos/subidas/${sConf}?desde=0`).set('Content-Type', 'application/octet-stream').send(PNG_1X1);
    expect((await coord.post(`/api/archivos/subidas/${sConf}/terminar`)).status).toBe(200);

    // 2. Trabajo público del practicante: dos subidas con el mismo nombre finalizan al mismo tiempo
    const trPub = (await coord.post('/api/trabajos').send({
      plantillaId: plantillaDis, titulo: 'Arte abierto', responsablePersonaId: personaPracti,
    })).body.codigo;
    await practi.post(`/api/trabajos/${trPub}/acciones/iniciar`).send({});
    const vPub = (await practi.get(`/api/trabajos/${trPub}`)).body.etapas[0].versiones[0].id;

    // Primero probamos que una subida sola del practicante NO filtra el trabajo confidencial (trConf)
    const uSolo = (await practi.post('/api/archivos/subidas').send({
      nombre: 'solo.png', tamano: PNG_1X1.length, destino: { tipo: 'version', trabajo: trPub, versionId: vPub },
    })).body.uuid;
    await practi.put(`/api/archivos/subidas/${uSolo}?desde=0`).set('Content-Type', 'application/octet-stream').send(PNG_1X1);
    const fSolo = await practi.post(`/api/archivos/subidas/${uSolo}/terminar`);
    expect(fSolo.status).toBe(200);
    expect(fSolo.body.duplicadoDe).toBeNull();

    // Ahora dos subidas concurrentes con el mismo nombre no se sobrescriben ni corrompen
    const u1 = (await practi.post('/api/archivos/subidas').send({
      nombre: 'banner.png', tamano: PNG_1X1.length, destino: { tipo: 'version', trabajo: trPub, versionId: vPub },
    })).body.uuid;
    const u2 = (await practi.post('/api/archivos/subidas').send({
      nombre: 'banner.png', tamano: PNG_1X1.length, destino: { tipo: 'version', trabajo: trPub, versionId: vPub },
    })).body.uuid;
    await practi.put(`/api/archivos/subidas/${u1}?desde=0`).set('Content-Type', 'application/octet-stream').send(PNG_1X1);
    await practi.put(`/api/archivos/subidas/${u2}?desde=0`).set('Content-Type', 'application/octet-stream').send(PNG_1X1);

    const [f1, f2] = await Promise.all([
      practi.post(`/api/archivos/subidas/${u1}/terminar`),
      practi.post(`/api/archivos/subidas/${u2}/terminar`),
    ]);
    expect(f1.status).toBe(200);
    expect(f2.status).toBe(200);
    expect(f1.body.duplicadoDe?.trabajo).not.toBe(trConf);
    expect(f2.body.duplicadoDe?.trabajo).not.toBe(trConf);
    // Ambos archivos existen y son legibles en disco
    expect((await practi.get(`/api/archivos/${u1}`)).status).toBe(200);
    expect((await practi.get(`/api/archivos/${u2}`)).status).toBe(200);
  });

  it('no permite eliminar adjuntos de una solicitud ya cerrada/rechazada', async () => {
    const tk = (await coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Luis', areaId: areaTI,
      titulo: 'Pedido que se rechazará', descripcion: 'Descripción larga del pedido con adjunto.',
    })).body.codigo;
    const s = (await coord.post('/api/archivos/subidas').send({
      nombre: 'ref.png', tamano: PNG_1X1.length, destino: { tipo: 'ticket', ticket: tk },
    })).body.uuid;
    await coord.put(`/api/archivos/subidas/${s}?desde=0`).set('Content-Type', 'application/octet-stream').send(PNG_1X1);
    expect((await coord.post(`/api/archivos/subidas/${s}/terminar`)).status).toBe(200);

    expect((await gerente.post(`/api/tickets/${tk}/acciones/rechazar`).send({ motivo: 'No procede este mes' })).status).toBe(200);
    const borrar = await coord.delete(`/api/archivos/${s}`);
    expect(borrar.status).toBe(409);

    // El filtro ?estado=abiertas no debe devolver solicitudes rechazadas ni cerradas
    const abiertas = await coord.get('/api/tickets?estado=nuevo,por_aprobar,requiere_info,aprobado,en_produccion,por_validar');
    expect(abiertas.status).toBe(200);
    expect(abiertas.body.tickets.some((x: { codigo: string }) => x.codigo === tk)).toBe(false);

    const rechazadas = await coord.get('/api/tickets?estado=rechazado');
    expect(rechazadas.status).toBe(200);
    expect(rechazadas.body.tickets.some((x: { codigo: string }) => x.codigo === tk)).toBe(true);
  });

  it('desactivar a una persona desactiva también su cuenta y corta las delegaciones que otorgó', async () => {
    const g2 = await crearYEntrar('gerente_baja', 'Gerente Baja', 'GER', ['gerencia']);
    const del = await admin.post('/api/delegaciones').send({
      titularId: g2.personaId, delegadoId: personaPracti, alcance: 'tickets',
    });
    expect(del.status).toBe(201);

    // Antes de desactivar: practi (sin ticket.aprobar) puede aprobar por delegación
    const tk1 = (await coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Ana', areaId: areaTI,
      titulo: 'Pedido antes de baja', descripcion: 'Descripción de prueba antes de la baja.',
    })).body.codigo;
    expect((await practi.post(`/api/tickets/${tk1}/acciones/aprobar`).send({ areaDestinoId: areaMktDis })).status).toBe(200);

    // TI desactiva la ficha de persona de gerente_baja
    const baja = await admin.put(`/api/usuarios/${g2.personaId}`).send({
      nombres: 'Gerente Baja', apellidos: 'Prueba', esExterno: false, activo: false,
    });
    expect(baja.status).toBe(200);

    // La delegación ya no debe conferir poder de aprobación
    const tk2 = (await coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Ana', areaId: areaTI,
      titulo: 'Pedido después de baja', descripcion: 'Descripción de prueba después de la baja.',
    })).body.codigo;
    expect((await practi.post(`/api/tickets/${tk2}/acciones/aprobar`).send({ areaDestinoId: areaMktDis })).status).toBe(403);
  });

  it('rechaza roles duplicados solapados y tipos inválidos en catálogos admin', async () => {
    const dup = await admin.post(`/api/usuarios/${personaPracti}/roles`).send({ rol: 'practicante' });
    expect(dup.status).toBe(409);

    const objEnTexto = await admin.post('/api/catalogos/admin/lugar').send({ nombre: { raro: true } });
    expect(objEnTexto.status).toBe(400);

    const boolEnOrden = await admin.post('/api/catalogos/admin/area').send({ codigo: 'TEST_A', nombre: 'Test', orden: true });
    expect(boolEnOrden.status).toBe(400);
  });

  it('impide auto-reseteo de contraseña del admin, oculta motivos confidenciales en consulta pública y bloquea X-Forwarded-Host falso', async () => {
    const yo = await admin.get('/api/auth/yo');
    const miPersonaId = yo.body.usuario.persona_id;
    const autoReset = await admin.post(`/api/usuarios/${miPersonaId}/reiniciar-contrasena`);
    expect(autoReset.status).toBe(400);

    // CSRF no se puede evadir con X-Forwarded-Host vacío/coma cuando trustProxy = 0
    const spoofComa = await coord.post('/api/tickets')
      .set('Origin', 'http://atacante.test:9999')
      .set('X-Forwarded-Host', ',')
      .send({});
    expect(spoofComa.status).toBe(403);

    const spoofHost = await coord.post('/api/tickets')
      .set('Origin', 'http://atacante.test:9999')
      .set('X-Forwarded-Host', 'atacante.test:9999')
      .send({});
    expect(spoofHost.status).toBe(403);

    // Ticket confidencial rechazado: la consulta pública NO debe exponer motivoCierre ni titulo
    const tkConf = (await coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Directorio', areaId: areaTI,
      titulo: 'Proyecto ultra reservado', descripcion: 'Detalles confidenciales del proyecto secreto.', confidencial: true,
    })).body.codigo;
    expect((await gerente.post(`/api/tickets/${tkConf}/acciones/rechazar`).send({ motivo: 'Presupuesto confidencial Q4' })).status).toBe(200);
    const pub = await request(app).get(`/api/publico/solicitudes/${tkConf}`);
    expect(pub.status).toBe(200);
    expect(pub.body.titulo).toBeNull();
    expect(pub.body.motivoCierre).toBeNull();
  });

  it('impide a implicados alterar equipo de trabajos confidenciales y secuestrar o desclasificar actividades', async () => {
    const extra = await crearYEntrar('extra_aud', 'Extra', 'MKT_DIS', ['practicante']);
    const trConf = (await coord.post('/api/trabajos').send({
      plantillaId: plantillaDis, titulo: 'Lanzamiento privado', responsablePersonaId: personaCoord,
      confidencial: true, implicados: [personaPracti],
    })).body.codigo;

    // El practicante implicado NO puede agregar a un tercero al equipo del trabajo confidencial
    const colar = await practi.put(`/api/trabajos/${trConf}`).send({ implicados: [personaPracti, extra.personaId] });
    expect(colar.status).toBe(403);

    // Actividad confidencial creada por coord con practi como participante
    const opAct = (await coord.get('/api/actividades/opciones')).body;
    const tipoAct = opAct.tipos.find((x: { requiere_lugar: boolean }) => !x.requiere_lugar) ?? opAct.tipos[0];
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    const act = (await coord.post('/api/actividades').send({
      tipoActividadId: tipoAct.id, titulo: 'Reunión confidencial', fecha: hoy,
      duracionMin: 30, estado: 'realizada', lugarTexto: 'Sala 1',
      responsablePersonaId: personaCoord, participantes: [personaPracti], confidencial: true,
    })).body;
    expect(act.id).toBeTruthy();

    // Practi NO puede apropiarse como responsable ni quitar confidencial ni agregar terceros
    const secuestro = await practi.put(`/api/actividades/${act.id}`).send({
      tipoActividadId: tipoAct.id, titulo: 'Reunión confidencial', fecha: hoy,
      duracionMin: 30, estado: 'realizada', lugarTexto: 'Sala 1',
      responsablePersonaId: personaPracti, participantes: [], confidencial: true,
    });
    expect(secuestro.status).toBe(403);

    const desclasificar = await practi.put(`/api/actividades/${act.id}`).send({
      tipoActividadId: tipoAct.id, titulo: 'Reunión confidencial', fecha: hoy,
      duracionMin: 30, estado: 'realizada', lugarTexto: 'Sala 1',
      responsablePersonaId: personaCoord, participantes: [personaPracti], confidencial: false,
    });
    expect(desclasificar.status).toBe(403);
  });

  it('aud.fn_auditar registra cambios solo de contraseña sin guardar el hash', async () => {
    const u = await crearYEntrar('clave_aud', 'Clave', 'MKT_DIS', ['practicante']);
    const c = await u.ag.post('/api/auth/cambiar-contrasena').send({ actual: DEFINITIVA, nueva: 'NuevaClave2026!' });
    expect(c.status).toBe(200);
    const logs = await bd().query<{ campos_cambiados: string[]; datos_despues: Record<string, unknown> }>(
      `select campos_cambiados, datos_despues from aud.registro_cambio
        where esquema = 'seg' and tabla = 'usuario' and registro_id = $1 and operacion = 'U'
        order by id desc limit 1`,
      [String(u.usuarioId)],
    );
    expect(logs.rows[0]?.campos_cambiados).toContain('hash_contrasena');
    expect(logs.rows[0]?.datos_despues).not.toHaveProperty('hash_contrasena');
  });
});
