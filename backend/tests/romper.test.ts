// Intenta romper el flujo: datos raros, pasos fuera de orden y dos personas a la vez.
// Cada intento debe terminar en una respuesta clara (nunca en un error interno).
// Con la variable SALIDA_ROMPER se guarda además un listado de lo que respondió cada intento.
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { cerrarBD, iniciarBD, bd } from '../src/config/db.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';

let app: ReturnType<typeof crearApp>;
const DEFINITIVA = 'ClaveSegura2026x';
const sesiones: Record<string, TestAgent> = {};
const persona: Record<string, number> = {};
let cat: any;
let opciones: any;
const notas: string[] = [];
type R = { status: number; body: any };

const area = (c: string) => cat.areas.find((a: any) => a.codigo === c).id;
const plantilla = (c: string) => opciones.plantillas.find((p: any) => p.codigo === c).id;
const pieza = (g: string) => cat.tiposPieza.find((t: any) => t.grupo === g).id;
const corto = (b: unknown) => JSON.stringify(b ?? null).slice(0, 170);

/** Ejecuta un intento, anota qué respondió y exige que sea una de las respuestas esperadas. */
async function sonda(nombre: string, esperados: number[], f: () => Promise<R>): Promise<R> {
  const r = await f();
  const ok = esperados.includes(r.status);
  notas.push(`${ok ? 'OK  ' : r.status >= 500 ? 'ERR5' : 'RARO'} ${r.status} | ${nombre}${ok ? '' : ` | esperaba ${esperados.join('/')} | ${corto(r.body)}`}`);
  expect(esperados, `${nombre}: respondió ${r.status} ${corto(r.body)}`).toContain(r.status);
  return r;
}
/** Dos peticiones a la vez: anota los dos resultados juntos. */
async function carrera(nombre: string, a: () => Promise<R>, b: () => Promise<R>, esperados: string[]) {
  const [x, y] = await Promise.all([a().catch(e => ({ status: 0, body: String(e) })), b().catch(e => ({ status: 0, body: String(e) }))]);
  const par = [x.status, y.status].sort().join('+');
  const ok = esperados.includes(par);
  notas.push(`${ok ? 'OK  ' : [x.status, y.status].some(s => s >= 500 || s === 0) ? 'ERR5' : 'RARO'} ${par} | A LA VEZ: ${nombre}${ok ? '' : ` | esperaba ${esperados.join(' o ')} | ${corto(x.body)} ${corto(y.body)}`}`);
  expect(esperados, `a la vez, ${nombre}: respondió ${par}`).toContain(par);
  return [x, y];
}
const nota = (t: string) => notas.push(`INFO --- | ${t}`);

const accionT = (u: string, codigo: string, nombre: string, datos: object = {}) => sesiones[u].post(`/api/tickets/${codigo}/acciones/${nombre}`).send(datos);
const accionJ = (u: string, codigo: string, nombre: string, datos: object = {}) => sesiones[u].post(`/api/trabajos/${codigo}/acciones/${nombre}`).send(datos);
const verJ = async (u: string, codigo: string) => (await sesiones[u].get(`/api/trabajos/${codigo}`)).body;
const etapaActual = (d: any) => d.etapas.find((e: any) => e.id === d.etapa_actual_id);
const borrador = (d: any) => etapaActual(d).versiones.at(-1);
const guardar = (u: string, codigo: string, v: number, datos: object) => sesiones[u].put(`/api/trabajos/${codigo}/versiones/${v}`).send(datos);
const terminar = (u: string, codigo: string, e: number, datos: object = {}) => sesiones[u].post(`/api/trabajos/${codigo}/etapas/${e}/terminar`).send(datos);
const decidir = (u: string, codigo: string, v: number, datos: object) => sesiones[u].post(`/api/trabajos/${codigo}/versiones/${v}/decision`).send(datos);

async function pedido(titulo: string, extra: object = {}) {
  const r = await sesiones.coord.post('/api/tickets').send({
    origen: 'verbal', solicitanteNombre: 'Rosa Contadora', areaId: area('CONT'), titulo,
    descripcion: 'Pedido de prueba para intentar romper el flujo.', ...extra,
  });
  expect(r.status, corto(r.body)).toBe(201);
  return r.body.codigo as string;
}
async function nuevoAV(u = 'realiza', extra: object = {}) {
  const r = await sesiones[u].post('/api/trabajos').send({
    plantillaId: plantilla('AV_PIEZA'), titulo: 'Reel de prueba', descripcion: 'Reel.', tipoPiezaId: pieza('video'), responsablePersonaId: persona[u], ...extra,
  });
  return r.body.codigo as string;
}

beforeAll(async () => {
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();
  const temporales: Record<string, string> = {};
  const alta = async (usuario: string, nombres: string, areaCodigo: string, roles: string[]) => {
    temporales[usuario] = (await crearUsuario({ usuario, nombres, apellidos: 'Prueba', areaCodigo, roles })).contrasenaTemporal;
  };
  await alta('admin', 'Admin', 'TI', ['admin_ti']);
  await alta('gerente', 'Gerente', 'GER', ['gerencia']);
  await alta('coord', 'Coordinación', 'MKT', ['coordinador']);
  await alta('lider', 'Líder', 'MKT_AV', ['lider_av']);
  await alta('realiza', 'Realizador', 'MKT_AV', ['realizador']);
  await alta('disena', 'Diseñadora', 'MKT_DIS', ['disenador']);
  await alta('practi', 'Practicante', 'MKT_AV', ['practicante']);
  await alta('victima', 'Víctima', 'MKT_AV', ['realizador']);
  for (const u of Object.keys(temporales)) {
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ usuario: u, contrasena: temporales[u] });
    await agente.post('/api/auth/cambiar-contrasena').send({ actual: temporales[u], nueva: DEFINITIVA });
    await agente.post('/api/auth/login').send({ usuario: u, contrasena: DEFINITIVA });
    sesiones[u] = agente;
    persona[u] = (await agente.get('/api/auth/yo')).body.usuario.persona_id;
  }
  cat = (await sesiones.coord.get('/api/catalogos')).body;
  opciones = (await sesiones.coord.get('/api/trabajos/opciones')).body;
});

afterAll(async () => {
  if (process.env.SALIDA_ROMPER) fs.writeFileSync(process.env.SALIDA_ROMPER, notas.join('\n'));
  await cerrarBD();
});

describe('romper', () => {
  it('formulario público con datos raros', async () => {
    const base = { solicitanteNombre: 'Solicitante', areaId: area('CONT'), titulo: 'Afiche de prueba', descripcion: 'Descripción suficiente para pasar la validación.' };
    const pub = (d: object) => request(app).post('/api/publico/solicitudes').send(d);
    await sonda('público: título con byte nulo', [400], () => pub({ ...base, titulo: 'Afi\u0000che nulo' }));
    await sonda('público: título de 10 000 letras', [400], () => pub({ ...base, titulo: 'a'.repeat(10_000) }));
    await sonda('público: descripción de 900 KB', [400, 413], () => pub({ ...base, descripcion: 'x'.repeat(900_000) }));
    await sonda('público: área que no existe', [400], () => pub({ ...base, areaId: 999_999 }));
    await sonda('público: área como texto', [400], () => pub({ ...base, areaId: 'CONT' }));
    await sonda('público: fecha deseada en el pasado', [400], () => pub({ ...base, fechaDeseada: '2020-01-01' }));
    await sonda('público: fecha imposible 31 de febrero', [400], () => pub({ ...base, fechaDeseada: '2027-02-31' }));
    const html = await sonda('público: título con <script>', [201, 400], () => pub({ ...base, titulo: '<script>alert(1)</script> <img src=x onerror=alert(1)>' }));
    if (html.status === 201) nota(`el título con HTML se guarda tal cual (React lo muestra como texto): ${html.body.codigo}`);
    await sonda('público: JSON mal formado', [400], () => request(app).post('/api/publico/solicitudes').set('Content-Type', 'application/json').send('{"titulo": '));
    await sonda('público: consultar código inventado', [404], () => request(app).get('/api/publico/solicitudes/TK-2099-99999'));
    await sonda("público: consultar código con comilla (inyección)", [400, 404], () => request(app).get(`/api/publico/solicitudes/${encodeURIComponent("x' or '1'='1")}`));
    await sonda('público: validar con clave como objeto', [400, 403], () => request(app).post('/api/publico/solicitudes/TK-2099-99999/validacion').send({ clave: { $ne: '' }, resultado: 'conforme' }));
  });

  it('solicitud: dos personas a la vez y pasos fuera de orden', async () => {
    const a = await pedido('Solicitud para doble aprobación');
    await carrera('dos personas aprueban la misma solicitud',
      () => accionT('gerente', a, 'aprobar', { areaDestinoId: area('MKT_DIS') }),
      () => accionT('coord', a, 'aprobar', { areaDestinoId: area('MKT_AV') }), ['200+409']);
    const d = (await sesiones.coord.get(`/api/tickets/${a}`)).body;
    nota(`tras la doble aprobación: estado ${d.estado}, área destino ${d.area_destino}, aprobaciones en la base: ${(await bd().query(`select count(*)::int n from flujo.aprobacion ap join tic.ticket t on t.id = ap.ticket_id where t.codigo = $1`, [a])).rows[0].n}`);

    await sonda('solicitud: acción que no existe', [400, 404], () => accionT('coord', a, 'explotar'));
    await sonda('solicitud: entregar sin haber iniciado', [409], () => accionT('coord', a, 'entregar'));
    await sonda('solicitud: validar sin estar por validar', [409], () => accionT('coord', a, 'validar', { resultado: 'conforme', canal: 'whatsapp' }));
    await sonda('solicitud: código con comilla', [400, 404], () => sesiones.coord.get(`/api/tickets/${encodeURIComponent("TK'--")}`));
    await sonda('solicitud: aprobar con responsable que no existe', [400], async () => {
      const b = await pedido('Responsable fantasma');
      return accionT('gerente', b, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: 999_999 });
    });

    // Entregar a mano mientras un trabajo sigue abierto
    await accionT('coord', a, 'iniciar');
    const j = await sesiones.disena.post('/api/trabajos').send({ plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: a, titulo: 'Banner', tipoPiezaId: pieza('digital'), responsablePersonaId: persona.disena });
    nota(`crear trabajo desde solicitud ya iniciada: ${j.status} ${corto(j.body)}`);
    const ent = await sonda('solicitud: entregar a mano con un trabajo todavía abierto', [409], () => accionT('coord', a, 'entregar'));
    void ent;
    await sonda('solicitud: cancelar con un trabajo abierto', [409], () => accionT('coord', a, 'cancelar', { motivo: 'Ya no va' }));
    if (j.body.codigo) {
      const dj = await verJ('disena', j.body.codigo);
      nota(`tras cancelar/entregar la solicitud, el trabajo ${j.body.codigo} quedó en estado: ${dj.estado}, solicitud: ${dj.ticket_estado}`);
    }
    const cerrada = await pedido('Para cancelar');
    await accionT('coord', cerrada, 'cancelar', { motivo: 'Prueba' });
    await sonda('trabajo: crear desde una solicitud cancelada', [400, 409], () => sesiones.disena.post('/api/trabajos').send({ plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: cerrada, titulo: 'No debería', tipoPiezaId: pieza('digital'), responsablePersonaId: persona.disena }));
    const sinAprobar = await pedido('Sin aprobar');
    await sonda('trabajo: crear desde una solicitud sin aprobar', [400, 409], () => sesiones.disena.post('/api/trabajos').send({ plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: sinAprobar, titulo: 'No debería', tipoPiezaId: pieza('digital'), responsablePersonaId: persona.disena }));
  });

  it('trabajo: datos raros al crear', async () => {
    const base = { plantillaId: plantilla('AV_PIEZA'), titulo: 'Reel raro', tipoPiezaId: pieza('video'), responsablePersonaId: persona.realiza };
    const crear = (d: object) => sesiones.realiza.post('/api/trabajos').send(d);
    await sonda('trabajo: responsable que no existe', [400], () => crear({ ...base, responsablePersonaId: 999_999 }));
    await sonda('trabajo: plantilla que no existe', [400, 404], () => crear({ ...base, plantillaId: 999_999 }));
    await sonda('trabajo: tipo de pieza de otro grupo (el flujo solo se sugiere, no se obliga)', [201, 400], () => crear({ ...base, tipoPiezaId: pieza('impreso') }));
    await sonda('trabajo: compromiso en el pasado', [400], () => crear({ ...base, fechaCompromiso: '2020-01-01' }));
    await sonda('trabajo: título con byte nulo', [400], () => crear({ ...base, titulo: 'Re\u0000el' }));
    await sonda('trabajo: equipo con la misma persona repetida', [201, 400], () => crear({ ...base, equipoPersonaIds: [persona.practi, persona.practi] }));
    await sonda('trabajo: código inventado', [404], () => sesiones.realiza.get('/api/trabajos/TR-2099-99999'));
  });

  it('trabajo: versiones, decisiones y carreras', async () => {
    const codigo = await nuevoAV();
    await accionJ('realiza', codigo, 'iniciar');
    let d = await verJ('realiza', codigo);
    const e = etapaActual(d);
    const v = borrador(d);
    await sonda('guion: texto de 950 KB', [200, 400, 413], () => guardar('realiza', codigo, v.id, { contenidoTexto: 'g'.repeat(950_000) }));
    await sonda('guion: enlace javascript:', [400], () => guardar('realiza', codigo, v.id, { enlaceExterno: 'javascript:alert(document.cookie)' }));
    await sonda('guion: enlace data:', [400], () => guardar('realiza', codigo, v.id, { enlaceExterno: 'data:text/html,<script>alert(1)</script>' }));
    await sonda('guion: lo guarda alguien que no participa', [403], () => guardar('victima', codigo, v.id, { contenidoTexto: 'Me metí en un guion ajeno.' }));
    await guardar('realiza', codigo, v.id, { contenidoTexto: 'Guion válido para la prueba de carreras.' });

    const otro = await nuevoAV('victima');
    await accionJ('victima', otro, 'iniciar');
    const dOtro = await verJ('victima', otro);
    await sonda('etapa de OTRO trabajo usada con mi código', [400, 403, 404, 409], () => terminar('realiza', codigo, etapaActual(dOtro).id));
    await sonda('versión de OTRO trabajo usada con mi código', [400, 403, 404], () => guardar('realiza', codigo, borrador(dOtro).id, { contenidoTexto: 'Escribo en la versión de otro trabajo.' }));
    nota(`texto del guion ajeno tras el intento: ${corto(borrador(await verJ('victima', otro)).contenido_texto)}`);

    await carrera('terminar la misma etapa dos veces', () => terminar('realiza', codigo, e.id), () => terminar('realiza', codigo, e.id), ['200+409', '200+400']);
    d = await verJ('realiza', codigo);
    nota(`tras terminar dos veces: estado ${d.estado}, etapa actual ${etapaActual(d)?.nombre}, versiones de la etapa: ${d.etapas[0].versiones.length}`);
    const enviada = d.etapas[0].versiones.at(-1);
    await sonda('guion: cambiarlo después de enviado a revisión', [409, 400], () => guardar('realiza', codigo, enviada.id, { contenidoTexto: 'Cambio a escondidas después de enviar.' }));
    await sonda('decidir: el autor aprueba su propio guion', [403], () => decidir('realiza', codigo, enviada.id, { decision: 'aprobado' }));
    await sonda('decidir: alguien sin rol de aprobador', [403], () => decidir('practi', codigo, enviada.id, { decision: 'aprobado' }));
    await sonda('decidir: decisión inventada', [400], () => decidir('gerente', codigo, enviada.id, { decision: 'tal_vez' }));
    await sonda('decidir: observar sin motivo', [400], () => decidir('gerente', codigo, enviada.id, { decision: 'observado' }));
    await carrera('Gerencia aprueba y observa la misma versión a la vez',
      () => decidir('gerente', codigo, enviada.id, { decision: 'aprobado' }),
      () => decidir('gerente', codigo, enviada.id, { decision: 'observado', motivo: 'Cambiar el cierre.' }), ['200+409']);
    d = await verJ('realiza', codigo);
    nota(`tras la doble decisión: estado ${d.estado}, etapa actual ${etapaActual(d)?.nombre}, decisiones guardadas: ${corto(d.etapas[0].versiones.map((x: any) => (x.decisiones ?? []).map((y: any) => y.decision)))}`);
    await sonda('decidir: otra vez sobre una versión ya decidida', [409], () => decidir('gerente', codigo, enviada.id, { decision: 'rechazado', motivo: 'Tarde.' }));

    await accionJ('realiza', codigo, 'pausar', { motivo: 'Pausa de prueba' });
    d = await verJ('realiza', codigo);
    if (etapaActual(d)) await sonda('en pausa: terminar una etapa', [409], () => terminar('realiza', codigo, etapaActual(d).id));
    await sonda('en pausa: pausar otra vez', [409], () => accionJ('realiza', codigo, 'pausar', { motivo: 'Otra' }));
    await accionJ('lider', codigo, 'descartar', { motivo: 'Descartado de prueba' });
    await sonda('descartado: reanudar', [409], () => accionJ('realiza', codigo, 'reanudar'));
    await sonda('descartado: comentar', [200, 201, 409], () => sesiones.realiza.post(`/api/trabajos/${codigo}/comentarios`).send({ cuerpo: 'Comentario en un trabajo descartado' }));
    await sonda('descartado: editar el título', [409, 403], () => sesiones.realiza.put(`/api/trabajos/${codigo}`).send({ titulo: 'Título cambiado tras descartar' }));
    await sonda('comentario vacío', [400], () => sesiones.realiza.post(`/api/trabajos/${otro}/comentarios`).send({ cuerpo: '   ' }));
    await sonda('comentario de 900 KB', [400, 413], () => sesiones.realiza.post(`/api/trabajos/${otro}/comentarios`).send({ cuerpo: 'c'.repeat(900_000) }));
    await sonda('omitir una etapa obligatoria', [400, 409, 403], () => sesiones.victima.post(`/api/trabajos/${otro}/etapas/${etapaActual(dOtro).id}/omitir`).send({ motivo: 'Me la salto' }));
  });

  it('códigos correlativos con varias altas a la vez', async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => sesiones.realiza.post('/api/trabajos').send({
      plantillaId: plantilla('AV_PIEZA'), titulo: `Reel simultáneo ${i}`, tipoPiezaId: pieza('video'), responsablePersonaId: persona.realiza,
    })));
    const codigos = rs.map(r => r.body.codigo);
    nota(`6 trabajos a la vez: estados ${rs.map(r => r.status).join(',')} | códigos distintos: ${new Set(codigos).size} de 6`);
    const ts = await Promise.all(Array.from({ length: 6 }, (_, i) => sesiones.coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Rosa', areaId: area('CONT'), titulo: `Pedido simultáneo ${i}`, descripcion: 'Pedido simultáneo de prueba para los correlativos.',
    })));
    nota(`6 solicitudes a la vez: estados ${ts.map(r => r.status).join(',')} | códigos distintos: ${new Set(ts.map(r => r.body.codigo)).size} de 6`);
  });

  it('cuentas, roles y catálogos', async () => {
    const yo = (await sesiones.admin.get('/api/auth/yo')).body.usuario;
    const ficha = (await sesiones.admin.get(`/api/usuarios/${yo.persona_id}`)).body;
    const rolAdmin = (ficha.roles ?? ficha.persona?.roles ?? []).find((r: any) => r.codigo === 'admin_ti' || r.rol === 'admin_ti' || r.rol_codigo === 'admin_ti');
    nota(`ficha del admin: claves ${Object.keys(ficha).join(',')} | rol: ${corto(rolAdmin)}`);
    if (rolAdmin) await sonda('el único administrador se quita su propio rol de TI', [400, 409], () => sesiones.admin.post(`/api/usuarios/${yo.persona_id}/roles/${rolAdmin.id}/retirar`).send({ motivo: 'Prueba' }));
    await sonda('el único administrador desactiva su propia cuenta', [400, 409], () => sesiones.admin.post(`/api/usuarios/${yo.persona_id}/cuenta/estado`).send({ activo: false, motivo: 'Prueba' }));
    nota(`¿el admin sigue pudiendo entrar a usuarios?: ${(await sesiones.admin.get('/api/usuarios')).status}`);

    await sonda('usuario: id con letras', [400, 404], () => sesiones.admin.get('/api/usuarios/abc'));
    await sonda('usuario: crear con usuario repetido', [400, 409], () => sesiones.admin.post('/api/usuarios').send({ nombres: 'Otro', apellidos: 'Admin', esExterno: false, cuenta: { usuario: 'gerente', roles: ['gerencia'] } }));
    await sonda('usuario: crear con rol inventado', [400], () => sesiones.admin.post('/api/usuarios').send({ nombres: 'Rol', apellidos: 'Raro', esExterno: false, cuenta: { usuario: 'rolraro', roles: ['dios'] } }));
    await sonda('login: usuario como objeto', [400], () => request(app).post('/api/auth/login').send({ usuario: { $gt: '' }, contrasena: 'x' }));
    await sonda('cambiar contraseña por una muy corta', [400], () => sesiones.practi.post('/api/auth/cambiar-contrasena').send({ actual: DEFINITIVA, nueva: '123' }));
    await sonda('cambiar contraseña por la misma', [400], () => sesiones.practi.post('/api/auth/cambiar-contrasena').send({ actual: DEFINITIVA, nueva: DEFINITIVA }));

    // Desactivar a alguien con trabajo en curso
    const suyo = await nuevoAV('victima');
    await accionJ('victima', suyo, 'iniciar');
    await sesiones.admin.post(`/api/usuarios/${persona.victima}/cuenta/estado`).send({ activo: false, motivo: 'Cese' });
    nota(`sesión de la persona desactivada: ${(await sesiones.victima.get('/api/trabajos')).status} | su trabajo sigue ${(await verJ('lider', suyo)).estado} a nombre de ${(await verJ('lider', suyo)).responsable}`);
    await sonda('trabajo nuevo a nombre de alguien con la CUENTA desactivada (la ficha sigue activa)', [201, 400], () => sesiones.lider.post('/api/trabajos').send({ plantillaId: plantilla('AV_PIEZA'), titulo: 'Para alguien que ya no está', tipoPiezaId: pieza('video'), responsablePersonaId: persona.victima }));
    await sonda('solicitud aprobada con responsable de CUENTA desactivada (la ficha sigue activa)', [200, 400], async () => {
      const b = await pedido('Para persona desactivada');
      return accionT('gerente', b, 'aprobar', { areaDestinoId: area('MKT_AV'), asignadoPersonaId: persona.victima });
    });
    const fichaV = (await sesiones.admin.get(`/api/usuarios/${persona.victima}`)).body.persona;
    await sonda('dar de baja la ficha de una persona', [200], () => sesiones.admin.put(`/api/usuarios/${persona.victima}`).send({ nombres: fichaV.nombres, apellidos: fichaV.apellidos, areaId: fichaV.area_id, esExterno: false, activo: false }));
    nota(`ficha de la persona tras darla de baja: activo=${(await sesiones.admin.get(`/api/usuarios/${persona.victima}`)).body.persona.activo}`);
    await sonda('trabajo nuevo a nombre de una persona dada de baja', [400], () => sesiones.lider.post('/api/trabajos').send({ plantillaId: plantilla('AV_PIEZA'), titulo: 'Para alguien dado de baja', tipoPiezaId: pieza('video'), responsablePersonaId: persona.victima }));
    await sonda('solicitud aprobada con responsable dado de baja', [400], async () => {
      const b = await pedido('Para persona de baja');
      return accionT('gerente', b, 'aprobar', { areaDestinoId: area('MKT_AV'), asignadoPersonaId: persona.victima });
    });

    const catAdmin = (u: string, clave: string, d: object) => sesiones[u].post(`/api/catalogos/admin/${clave}`).send(d);
    await sonda('catálogo: código repetido', [409], () => catAdmin('admin', 'canal', { codigo: 'FACEBOOK', nombre: 'Facebook otra vez', tipo: 'red_social' }));
    await sonda('catálogo: referencia a un área que no existe', [400], () => catAdmin('admin', 'tipo_actividad', { codigo: 'RARO', nombre: 'Raro', area_id: 999_999 }));
    await sonda('catálogo: nombre con byte nulo', [400], () => catAdmin('admin', 'lugar', { nombre: 'Par\u0000que' }));
    const areas = (await sesiones.admin.get('/api/catalogos/admin/area')).body.filas;
    const mkt = areas.find((a: any) => a.codigo === 'MKT');
    const dis = areas.find((a: any) => a.codigo === 'MKT_DIS');
    await sonda('catálogo: ciclo (Marketing pertenece a su propia subárea)', [400, 409], () => sesiones.admin.put(`/api/catalogos/admin/area/${mkt.id}`).send({ area_padre_id: dis.id }));
    await sonda('catálogo: desactivar un área con solicitudes y personas', [200, 409], () => sesiones.admin.put(`/api/catalogos/admin/area/${areas.find((a: any) => a.codigo === 'CONT').id}`).send({ activo: false }));
    nota(`formulario público tras desactivar Contabilidad: ¿sigue ofreciéndola?: ${(await request(app).get('/api/publico/catalogos')).body.areas?.some((a: any) => a.codigo === 'CONT')}`);
    await sonda('solicitud nueva de un área desactivada', [400], () => sesiones.coord.post('/api/tickets').send({ origen: 'verbal', solicitanteNombre: 'Rosa', areaId: area('CONT'), titulo: 'Pedido de un área que ya no existe', descripcion: 'Pedido de prueba de un área desactivada.' }));
    await sesiones.admin.put(`/api/catalogos/admin/area/${areas.find((a: any) => a.codigo === 'CONT').id}`).send({ activo: true });

    await sonda('delegación: a uno mismo', [400], () => sesiones.gerente.post('/api/delegaciones').send({ titularId: persona.gerente, delegadoId: persona.gerente, alcance: 'todo' }));
    await sonda('delegación: termina antes de empezar', [400], () => sesiones.gerente.post('/api/delegaciones').send({ titularId: persona.gerente, delegadoId: persona.coord, alcance: 'todo', desde: '2027-03-10', hasta: '2027-03-01' }));
    await sonda('delegación: a una persona desactivada', [400], () => sesiones.gerente.post('/api/delegaciones').send({ titularId: persona.gerente, delegadoId: persona.victima, alcance: 'todo' }));
  });

  it('archivos, actividades e ingreso', async () => {
    const codigo = await nuevoAV('realiza');
    await accionJ('realiza', codigo, 'iniciar');
    const v = borrador(await verJ('realiza', codigo)).id;
    const destino = { tipo: 'version', trabajo: codigo, versionId: v };
    const inicio = (u: string, nombre: unknown, tamano: unknown, d: object = destino) => sesiones[u].post('/api/archivos/subidas').send({ nombre, tamano, destino: d });
    await sonda('archivo: nombre que intenta salir de la carpeta (../../)', [201, 400], async () => {
      const r = await inicio('realiza', '..\\..\\..\\Windows\\win.ini.png', 10);
      if (r.status === 201) {
        nota(`nombre peligroso aceptado; uuid ${r.body.uuid}. Se guarda con el nombre limpio: ${corto(r.body)}`);
        await sesiones.realiza.delete(`/api/archivos/subidas/${r.body.uuid}`);
      }
      return r;
    });
    await sonda('archivo: nombre con byte nulo', [400], () => inicio('realiza', 'foto\u0000.png', 10));
    await sonda('archivo: nombre de 5 000 letras', [400], () => inicio('realiza', `${'a'.repeat(5000)}.png`, 10));
    await sonda('archivo: tamaño negativo', [400], () => inicio('realiza', 'foto.png', -5));
    await sonda('archivo: tamaño como texto', [400], () => inicio('realiza', 'foto.png', 'mucho'));
    await sonda('archivo: programa con doble extensión', [400], () => inicio('realiza', 'factura.pdf.exe', 10));
    await sonda('archivo: versión de un trabajo ajeno', [400, 403, 404], () => inicio('disena', 'foto.png', 10));
    await sonda('archivo: destino inventado', [400], () => inicio('realiza', 'foto.png', 10, { tipo: 'sistema', ruta: 'C:/Windows' }));
    const ok = await inicio('realiza', 'toma.png', 20);
    const ruta = `/api/archivos/subidas/${ok.body.uuid}`;
    const parte = (u: string, desde: unknown, datos: Buffer) => sesiones[u].put(ruta).query({ desde: desde as number }).set('Content-Type', 'application/octet-stream').send(datos);
    await sonda('archivo: parte enviada por otra persona', [403, 404], () => parte('disena', 0, Buffer.alloc(10)));
    await sonda('archivo: parte con posición negativa', [400, 409], () => parte('realiza', -1, Buffer.alloc(10)));
    await sonda('archivo: parte más grande que lo declarado', [400, 409, 413], () => parte('realiza', 0, Buffer.alloc(5000)));
    await sonda('archivo: terminar sin haber enviado todo', [400, 409], () => sesiones.realiza.post(`${ruta}/terminar`));
    await sonda('archivo: ver uno que no existe', [404], () => sesiones.realiza.get('/api/archivos/00000000-0000-4000-8000-000000000000'));
    await sonda('archivo: identificador con ruta', [400, 404], () => sesiones.realiza.get(`/api/archivos/${encodeURIComponent('../../.env')}`));
    await sesiones.realiza.delete(ruta);

    const op = (await sesiones.realiza.get('/api/actividades/opciones')).body;
    const tipo = (op.tipos ?? op.tiposActividad ?? [])[0]?.id;
    nota(`opciones de actividades: ${Object.keys(op).join(',')} | tipo ${tipo}`);
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    const base = { tipoActividadId: tipo, titulo: 'Grabación de prueba', fecha: hoy, horaInicio: '09:00', horaFin: '10:00', lugarTexto: 'Sede central', estado: 'realizada' };
    const act = (d: object) => sesiones.realiza.post('/api/actividades').send(d);
    await sonda('actividad: termina antes de empezar', [400], () => act({ ...base, horaInicio: '15:00', horaFin: '09:00' }));
    await sonda('actividad: fecha imposible (30 de febrero)', [400], () => act({ ...base, fecha: '2027-02-30' }));
    await sonda('actividad: hora 25:99', [400], () => act({ ...base, horaInicio: '25:99' }));
    await sonda('actividad: participante que no existe', [400], () => act({ ...base, participantes: [999_999] }));
    await sonda('actividad: 200 participantes', [400], () => act({ ...base, participantes: Array.from({ length: 200 }, (_, i) => i + 1) }));
    await sonda('actividad: trabajo que no existe', [400, 404], () => act({ ...base, trabajoCodigo: 'TR-2099-99999' }));
    await sonda('actividad: tipo que no existe', [400], () => act({ ...base, tipoActividadId: 999_999 }));
    await sonda('actividad: rango de consulta al revés', [200, 400], () => sesiones.realiza.get('/api/actividades').query({ desde: '2027-05-10', hasta: '2027-05-01' }));
    await sonda('actividad: rango de 50 años', [200, 400], () => sesiones.realiza.get('/api/actividades').query({ desde: '2000-01-01', hasta: '2050-01-01' }));
    await sonda('actividad: editar una que no existe', [404], () => sesiones.realiza.put('/api/actividades/999999').send(base));

    // Ingreso: el límite de intentos es por equipo (IP); en estas pruebas todos comparten la misma
    const nuevo = request.agent(app);
    const intentos: number[] = [];
    for (let i = 0; i < 8; i++) intentos.push((await nuevo.post('/api/auth/login').send({ usuario: 'practi', contrasena: `mala-${i}` })).status);
    nota(`8 contraseñas malas seguidas: ${intentos.join(',')}`);
    await sonda('ingreso: clave correcta justo después de muchos intentos fallidos (debe seguir bloqueado)', [401, 423, 429], () => nuevo.post('/api/auth/login').send({ usuario: 'practi', contrasena: DEFINITIVA }));
    await sonda('ingreso: usuario que no existe no revela si existe', [401, 429], () => request(app).post('/api/auth/login').send({ usuario: 'no_existo', contrasena: 'x'.repeat(12) }));
    await sonda('ingreso: contraseña de 200 000 letras', [400, 401, 429], () => request(app).post('/api/auth/login').send({ usuario: 'coord', contrasena: 'x'.repeat(200_000) }));
    await sonda('sesión: galleta inventada', [401], () => request(app).get('/api/trabajos').set('Cookie', 'mkt_sesion=inventada; sesion=inventada'));
    const salir = sesiones.disena;
    const galleta = String(((await salir.get('/api/auth/yo')) as any).req.getHeader('cookie') ?? '');
    expect(galleta.length).toBeGreaterThan(20);
    await sonda('sesión: la galleta sirve mientras la sesión está abierta', [200], () => request(app).get('/api/trabajos').set('Cookie', galleta));
    await salir.post('/api/auth/logout');
    await sonda('sesión: reutilizar la galleta después de cerrar sesión', [401], () => request(app).get('/api/trabajos').set('Cookie', galleta));
    await sonda('ruta que no existe', [404], () => sesiones.coord.get('/api/no-existe'));
    await sonda('método no previsto', [404, 405], () => sesiones.coord.delete('/api/trabajos'));
  });

  it('decisión repetida y confidencialidad que se hereda', async () => {
    // Un envío repetido de la decisión no debe caer en otro nivel
    const codigo = await nuevoAV('realiza');
    await accionJ('realiza', codigo, 'iniciar');
    let d = await verJ('realiza', codigo);
    await guardar('realiza', codigo, borrador(d).id, { contenidoTexto: 'Guion para probar la decisión repetida.' });
    await terminar('realiza', codigo, etapaActual(d).id);
    d = await verJ('gerente', codigo);
    const enviada = d.etapas[0].versiones.at(-1);
    // Las pantallas envían el nivel que muestran: la lista de pendientes y el detalle tienen que traerlo
    const pend = (await sesiones.gerente.get('/api/trabajos/pendientes')).body;
    const fila = (Array.isArray(pend) ? pend : pend.pendientes ?? []).find((p: any) => p.codigo === codigo);
    expect(fila?.nivel_pendiente).toBe(enviada.nivel_pendiente);
    expect(d.revision?.nivel?.nivel).toBe(enviada.nivel_pendiente);
    await sonda('decidir indicando un nivel que no es el pendiente', [409], () => decidir('gerente', codigo, enviada.id, { decision: 'aprobado', nivel: enviada.nivel_pendiente + 1 }));
    await sonda('decidir indicando el nivel correcto', [200], () => decidir('gerente', codigo, enviada.id, { decision: 'aprobado', nivel: enviada.nivel_pendiente }));

    // Solicitud que se vuelve confidencial después de tener un trabajo
    const tk = await pedido('Campaña que luego será reservada');
    await accionT('gerente', tk, 'aprobar', { areaDestinoId: area('MKT_AV') });
    const j = (await sesiones.realiza.post('/api/trabajos').send({ plantillaId: plantilla('AV_PIEZA'), ticketCodigo: tk, titulo: 'Video reservado', tipoPiezaId: pieza('video'), responsablePersonaId: persona.realiza })).body.codigo;
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    const tipo = (await sesiones.realiza.get('/api/actividades/opciones')).body.tipos[0].id;
    const act = await sesiones.realiza.post('/api/actividades').send({ tipoActividadId: tipo, titulo: 'Grabación reservada', fecha: hoy, horaInicio: '09:00', horaFin: '10:00', lugarTexto: 'Sede central', estado: 'realizada', trabajoCodigo: j });
    expect(act.status).toBe(201);
    const laVe = async (u: string) => JSON.stringify((await sesiones[u].get('/api/actividades').query({ desde: hoy, hasta: hoy })).body).includes('Grabación reservada');
    await sonda('antes de marcarla: el practicante ve el trabajo', [200], () => sesiones.practi.get(`/api/trabajos/${j}`));
    expect(await laVe('practi')).toBe(true);
    await sonda('marcar la solicitud como confidencial', [200], () => accionT('coord', tk, 'asignar', { confidencial: true }));
    await sonda('después: el practicante ya no ve el trabajo de esa solicitud', [404], () => sesiones.practi.get(`/api/trabajos/${j}`));
    expect(await laVe('practi')).toBe(false);
    expect(await laVe('realiza')).toBe(true);

    // Trabajo sin solicitud que se vuelve confidencial: su actividad también
    const k = await nuevoAV('realiza');
    const act2 = await sesiones.realiza.post('/api/actividades').send({ tipoActividadId: tipo, titulo: 'Reunión del proyecto sorpresa', fecha: hoy, horaInicio: '11:00', horaFin: '12:00', lugarTexto: 'Sede central', estado: 'realizada', trabajoCodigo: k });
    expect(act2.status).toBe(201);
    const ve2 = async (u: string) => JSON.stringify((await sesiones[u].get('/api/actividades').query({ desde: hoy, hasta: hoy })).body).includes('proyecto sorpresa');
    expect(await ve2('practi')).toBe(true);
    await sonda('marcar el trabajo como confidencial', [200], () => sesiones.realiza.put(`/api/trabajos/${k}`).send({ confidencial: true }));
    expect(await ve2('practi')).toBe(false);

    // Duplicados en cadena
    const a = await pedido('Volante A');
    const b = await pedido('Volante B');
    await accionT('coord', a, 'duplicado', { codigoOriginal: b });
    await sonda('duplicado: apuntar a una que ya es duplicada (ciclo)', [400], () => accionT('coord', b, 'duplicado', { codigoOriginal: a }));
  });
});
