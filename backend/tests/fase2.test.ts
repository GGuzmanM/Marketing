import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { cerrarBD, iniciarBD, bd } from '../src/config/db.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';

let app: ReturnType<typeof crearApp>;
const temporales: Record<string, string> = {};
const DEFINITIVA = 'ClaveSegura2026x';
const sesiones: Record<string, TestAgent> = {};
const persona: Record<string, number> = {};
let areas: { id: number; codigo: string }[] = [];
let tiposPieza: { id: number; codigo: string; grupo: string }[] = [];
let opciones: {
  plantillas: { id: number; codigo: string; etapas: { codigo: string; niveles: { nombre: string }[] }[] }[];
  camposPorGrupo: Record<string, { clave: string }[]>;
  motivos: { id: number; tipo: string }[];
  canales: { id: number; nombre: string }[];
};

const plantilla = (codigo: string) => opciones.plantillas.find(p => p.codigo === codigo)!.id;
const pieza = (grupo: string) => tiposPieza.find(t => t.grupo === grupo)!.id;
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

beforeAll(async () => {
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();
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
  await alta('control', 'Controller', 'CONT', ['controller']);
  for (const u of Object.keys(temporales)) {
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ usuario: u, contrasena: temporales[u] });
    await agente.post('/api/auth/cambiar-contrasena').send({ actual: temporales[u], nueva: DEFINITIVA });
    await agente.post('/api/auth/login').send({ usuario: u, contrasena: DEFINITIVA });
    sesiones[u] = agente;
    persona[u] = (await agente.get('/api/auth/yo')).body.usuario.persona_id;
  }
  const cat = (await sesiones.coord.get('/api/catalogos')).body;
  areas = cat.areas;
  tiposPieza = cat.tiposPieza;
  opciones = (await sesiones.coord.get('/api/trabajos/opciones')).body;
});

afterAll(cerrarBD);

const ver = async (u: string, codigo: string) => (await sesiones[u].get(`/api/trabajos/${codigo}`)).body;
const accion = (u: string, codigo: string, nombre: string, datos: object = {}) =>
  sesiones[u].post(`/api/trabajos/${codigo}/acciones/${nombre}`).send(datos);
const etapaActual = (d: any) => d.etapas.find((e: any) => e.id === d.etapa_actual_id);
const borrador = (d: any) => etapaActual(d).versiones.at(-1);
const guardar = (u: string, codigo: string, versionId: number, datos: object) =>
  sesiones[u].put(`/api/trabajos/${codigo}/versiones/${versionId}`).send(datos);
const terminar = (u: string, codigo: string, etapaId: number, datos: object = {}) =>
  sesiones[u].post(`/api/trabajos/${codigo}/etapas/${etapaId}/terminar`).send(datos);
const decidir = (u: string, codigo: string, versionId: number, datos: object) =>
  sesiones[u].post(`/api/trabajos/${codigo}/versiones/${versionId}/decision`).send(datos);

async function nuevoAV(u = 'realiza', extra: object = {}) {
  const r = await sesiones[u].post('/api/trabajos').send({
    plantillaId: plantilla('AV_PIEZA'), titulo: 'Reel de plantillas ortopédicas', descripcion: 'Reel para redes.',
    tipoPiezaId: pieza('video'), responsablePersonaId: persona[u], ...extra,
  });
  expect(r.status).toBe(201);
  return r.body.codigo as string;
}

/** Termina la etapa en curso; si es de producción le pone contenido antes. */
async function completarEtapa(u: string, codigo: string) {
  const d = await ver(u, codigo);
  const e = etapaActual(d);
  if (e.tipo === 'produccion') {
    const datos = e.permite_texto ? { contenidoTexto: `Contenido de ${e.nombre} con la palabra plantígrado.` } : { enlaceExterno: 'https://frame.io/pieza/abc' };
    expect((await guardar(u, codigo, borrador(d).id, datos)).status).toBe(200);
  }
  const r = await terminar(u, codigo, e.id);
  expect(r.status).toBe(200);
  return r.body;
}

describe('opciones', () => {
  it('trae los flujos con sus etapas, niveles y los campos por tipo de pieza', () => {
    expect(opciones.plantillas.map(p => p.codigo).sort()).toEqual(['AV_PIEZA', 'DIS_DIGITAL', 'DIS_FORMATO', 'DIS_IMPRESO']);
    const av = opciones.plantillas.find(p => p.codigo === 'AV_PIEZA')!;
    expect(av.etapas.map(e => e.codigo)).toEqual(['GUION', 'PREPRODUCCION', 'GRABACION', 'MATERIAL', 'EDICION', 'PUBLICACION']);
    expect(av.etapas[4].niveles.map(n => n.nombre)).toEqual(['Revisión interna', 'Aprobación Gerencia']);
    expect(opciones.camposPorGrupo.video.map(c => c.clave)).toContain('duracion');
  });
});

describe('flujo audiovisual completo', () => {
  let codigo = '';
  let guionId = 0;

  it('crea el trabajo con las etapas de la plantilla y solo los campos de su tipo de pieza', async () => {
    codigo = await nuevoAV('realiza', { datos: { duracion: '30 segundos', formato: 'Vertical 9:16', inventado: 'x' } });
    expect(codigo).toMatch(/^TR-\d{4}-\d{5}$/);
    const d = await ver('realiza', codigo);
    expect(d.estado).toBe('pendiente');
    expect(d.etapas).toHaveLength(6);
    expect(d.datos).toEqual({ duracion: '30 segundos', formato: 'Vertical 9:16' });
    expect(d.acciones).toContain('iniciar');
    guionId = d.etapas[0].id;
    const malo = await sesiones.realiza.post('/api/trabajos').send({
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Otro reel de prueba', tipoPiezaId: pieza('video'),
      responsablePersonaId: persona.realiza, datos: { formato: 'Redondo' },
    });
    expect(malo.status).toBe(400);
  });

  it('quien solo lee no crea ni edita', async () => {
    const r = await sesiones.control.post('/api/trabajos').send({
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Intento del controller', responsablePersonaId: persona.realiza,
    });
    expect(r.status).toBe(403);
    expect((await sesiones.control.get(`/api/trabajos/${codigo}`)).status).toBe(200);
    expect((await accion('control', codigo, 'iniciar')).status).toBe(403);
  });

  it('al iniciar abre la primera etapa con su versión 1', async () => {
    expect((await accion('realiza', codigo, 'iniciar')).body.estado).toBe('en_curso');
    const d = await ver('realiza', codigo);
    expect(etapaActual(d).nombre).toBe('Guion');
    expect(borrador(d)).toMatchObject({ numero: 1, estado: 'borrador' });
    expect((await accion('realiza', codigo, 'iniciar')).status).toBe(409);
  });

  it('no se envía un guion vacío; con texto pasa a revisión de Gerencia', async () => {
    const d = await ver('realiza', codigo);
    expect((await terminar('realiza', codigo, guionId)).status).toBe(400);
    expect((await guardar('realiza', codigo, borrador(d).id, { enlaceExterno: 'no-es-enlace' })).status).toBe(400);
    expect((await guardar('realiza', codigo, borrador(d).id, { contenidoTexto: 'ESCENA 1. Paciente camina con plantillas nuevas.' })).status).toBe(200);
    const r = await terminar('realiza', codigo, guionId);
    expect(r.body).toMatchObject({ estado: 'en_revision', enRevision: true });
    // Enviada ya no se edita
    expect((await guardar('realiza', codigo, borrador(d).id, { contenidoTexto: 'Cambio tardío en el guion' })).status).toBe(409);
  });

  it('cada quien ve lo que le toca decidir o registrar', async () => {
    const deGerencia = (await sesiones.gerente.get('/api/trabajos/pendientes')).body.pendientes;
    expect(deGerencia.find((p: any) => p.codigo === codigo)).toMatchObject({ modo: 'decidir', nivel_nombre: 'Aprobación Gerencia' });
    const delRealizador = (await sesiones.realiza.get('/api/trabajos/pendientes')).body.pendientes;
    expect(delRealizador.find((p: any) => p.codigo === codigo).modo).toBe('registrar');
    expect((await sesiones.practi.get('/api/trabajos/pendientes')).body.pendientes).toHaveLength(0);
    const d = await ver('realiza', codigo);
    expect(d.revision).toMatchObject({ puedeDecidir: false, puedeRegistrar: true });
    expect(d.revision.aprobadores.map((a: any) => a.nombre).sort()).toEqual(['Coordinación Prueba', 'Gerente Prueba']);
  });

  it('el autor no decide; Gerencia observa con motivo y se abre la versión 2', async () => {
    const v1 = borrador(await ver('realiza', codigo));
    expect((await decidir('realiza', codigo, v1.id, { decision: 'aprobado' })).status).toBe(403);
    expect((await decidir('practi', codigo, v1.id, { decision: 'aprobado' })).status).toBe(403);
    expect((await decidir('gerente', codigo, v1.id, { decision: 'observado' })).status).toBe(400);
    const r = await decidir('gerente', codigo, v1.id, { decision: 'observado', comentario: 'Falta el cierre con la marca.' });
    expect(r.body).toMatchObject({ estado: 'por_corregir', etapaRetorno: 'Guion' });
    const d = await ver('realiza', codigo);
    const guion = d.etapas[0];
    expect(guion).toMatchObject({ estado: 'por_corregir', ciclos: 1 });
    expect(guion.versiones.map((v: any) => [v.numero, v.estado])).toEqual([[1, 'observada'], [2, 'borrador']]);
    expect(guion.versiones[1].contenido_texto).toContain('ESCENA 1');
    expect(guion.versiones[0].decisiones[0]).toMatchObject({ decision: 'observado', aprobador: 'Gerente Prueba', registrado_por_tercero: false });
  });

  it('el equipo registra la aprobación que Gerencia dio por WhatsApp', async () => {
    const d = await ver('realiza', codigo);
    await guardar('realiza', codigo, borrador(d).id, { contenidoTexto: 'ESCENA 1. Paciente camina. CIERRE con el logo de Limablue.' });
    await terminar('realiza', codigo, guionId);
    const v2 = borrador(await ver('realiza', codigo));
    // Sin canal sería una decisión propia, que no le corresponde
    expect((await decidir('realiza', codigo, v2.id, { decision: 'aprobado', enNombreDePersonaId: persona.gerente })).status).toBe(403);
    // En nombre de alguien que no aprueba en este nivel
    expect((await decidir('realiza', codigo, v2.id, { decision: 'aprobado', canal: 'whatsapp', enNombreDePersonaId: persona.lider })).status).toBe(400);
    const r = await decidir('realiza', codigo, v2.id, { decision: 'aprobado', canal: 'whatsapp', enNombreDePersonaId: persona.gerente });
    expect(r.body.estado).toBe('en_curso');
    const despues = await ver('realiza', codigo);
    expect(despues.etapas[0].versiones[1].decisiones[0]).toMatchObject({
      decision: 'aprobado', aprobador: 'Gerente Prueba', registrado_por: 'Realizador Prueba', registrado_por_tercero: true, canal: 'whatsapp',
    });
    expect(etapaActual(despues).nombre).toBe('Preproducción');
    const terceros = await bd().query('select 1 from rep.v_aprobaciones_terceros');
    expect(terceros.rows.length).toBeGreaterThan(0);
  });

  it('una versión aprobada no se puede cambiar ni desde la base', async () => {
    const d = await ver('realiza', codigo);
    const aprobada = d.etapas[0].versiones[1];
    expect(aprobada.estado).toBe('aprobada');
    await expect(bd().query(`update flujo.etapa_version set contenido_texto = 'otro' where id = $1`, [aprobada.id])).rejects.toThrow(/aprobada/);
  });

  it('las etapas sin niveles avanzan solas hasta Edición', async () => {
    expect((await completarEtapa('realiza', codigo)).enRevision).toBe(false); // Preproducción
    await completarEtapa('realiza', codigo); // Grabación (registro, sin contenido)
    await completarEtapa('realiza', codigo); // Material
    const d = await ver('realiza', codigo);
    expect(etapaActual(d).nombre).toBe('Edición');
    expect(d.etapas.slice(0, 4).every((e: any) => e.estado === 'aprobada')).toBe(true);
  });

  it('Edición exige el enlace y pasa por revisión interna y luego Gerencia', async () => {
    const d = await ver('realiza', codigo);
    const edicion = etapaActual(d);
    expect((await terminar('realiza', codigo, edicion.id)).status).toBe(400);
    await guardar('realiza', codigo, borrador(d).id, { enlaceExterno: 'https://frame.io/reel/v1', notas: 'Primera versión' });
    expect((await terminar('realiza', codigo, edicion.id)).body.enRevision).toBe(true);
    const v = borrador(await ver('realiza', codigo));
    expect((await decidir('gerente', codigo, v.id, { decision: 'aprobado' })).status).toBe(403); // aún es nivel 1
    const r1 = await decidir('lider', codigo, v.id, { decision: 'aprobado' });
    expect(r1.body).toMatchObject({ estado: 'en_revision', siguienteNivel: 'Aprobación Gerencia' });
    expect((await decidir('lider', codigo, v.id, { decision: 'aprobado' })).status).toBe(403); // el nivel 2 no es suyo
  });

  it('Gerencia manda a rehacer desde el guion: nada se borra y cada etapa genera versión nueva', async () => {
    const antes = await ver('gerente', codigo);
    const v = borrador(antes);
    const r = await decidir('gerente', codigo, v.id, { decision: 'rechazado', comentario: 'Cambió el enfoque de la campaña.', etapaRetornoId: guionId });
    expect(r.body).toMatchObject({ estado: 'por_corregir', etapaRetorno: 'Guion' });
    const d = await ver('realiza', codigo);
    expect(d.etapas.map((e: any) => e.estado)).toEqual(['por_corregir', 'pendiente', 'pendiente', 'pendiente', 'pendiente', 'pendiente']);
    expect(d.etapas[0].versiones.map((x: any) => x.estado)).toEqual(['observada', 'aprobada', 'borrador']);
    expect(d.etapas[4].versiones.map((x: any) => x.estado)).toEqual(['rechazada']);
    expect(d.version_final_id).toBeNull();
    expect(d.etapas[0].ciclos).toBe(2);
  });

  it('se rehace hasta publicar; la versión final queda marcada', async () => {
    await completarEtapa('realiza', codigo); // Guion v3 → revisión
    let d = await ver('gerente', codigo);
    expect((await decidir('gerente', codigo, borrador(d).id, { decision: 'aprobado' })).body.estado).toBe('en_curso');
    await completarEtapa('realiza', codigo); // Preproducción v2
    await completarEtapa('realiza', codigo); // Grabación
    await completarEtapa('realiza', codigo); // Material
    await completarEtapa('realiza', codigo); // Edición v2 → revisión
    d = await ver('lider', codigo);
    await decidir('lider', codigo, borrador(d).id, { decision: 'aprobado' });
    const r = await decidir('gerente', codigo, borrador(d).id, { decision: 'aprobado', comentario: 'Listo para publicar' });
    expect(r.body.estado).toBe('en_curso');
    d = await ver('realiza', codigo);
    expect(etapaActual(d).nombre).toBe('Publicación');
    expect(d.version_final_id).toBe(d.etapas[4].versiones.at(-1).id);
    expect(d.etapas[1].versiones).toHaveLength(2);

    const pub = etapaActual(d);
    expect((await terminar('realiza', codigo, pub.id)).status).toBe(400);
    const tiktok = opciones.canales.find(c => c.nombre === 'TikTok')!.id;
    expect((await terminar('realiza', codigo, pub.id, { publicacion: { tipo: 'publicado', canalId: tiktok, fecha: '2999-01-01' } })).status).toBe(400);
    const fin = await terminar('realiza', codigo, pub.id, {
      publicacion: { tipo: 'publicado', canalId: tiktok, fecha: hoy(), enlace: 'https://www.tiktok.com/@limablue/video/1' },
    });
    expect(fin.body.estado).toBe('publicado');
    d = await ver('control', codigo);
    expect(d.publicaciones).toHaveLength(1);
    expect(d.publicaciones[0]).toMatchObject({ tipo: 'publicado', canal: 'TikTok' });
    expect(d.cerrado_en).not.toBeNull();
    expect((await sesiones.realiza.put(`/api/trabajos/${codigo}`).send({ titulo: 'Título nuevo del reel' })).status).toBe(409);
  });

  it('el buscador de guiones encuentra el texto', async () => {
    const r = await sesiones.realiza.get('/api/trabajos/guiones').query({ texto: 'plantígrado' });
    expect(r.body.resultados.some((x: any) => x.codigo === codigo)).toBe(true);
    expect((await sesiones.realiza.get('/api/trabajos/guiones').query({ texto: 'zz' })).status).toBe(400);
  });
});

describe('reglas de aprobación', () => {
  it('nadie aprueba su propio trabajo en el nivel de Gerencia; en revisión interna el líder sí', async () => {
    // Guion de la coordinadora: es rol alterno de Gerencia pero no puede aprobarse a sí misma
    const codigo = await nuevoAV('coord');
    await accion('coord', codigo, 'iniciar');
    await completarEtapa('coord', codigo);
    const v = borrador(await ver('coord', codigo));
    expect((await decidir('coord', codigo, v.id, { decision: 'aprobado' })).status).toBe(409);
    expect((await sesiones.coord.get('/api/trabajos/pendientes')).body.pendientes.some((p: any) => p.codigo === codigo && p.modo === 'decidir')).toBe(false);
    expect((await decidir('gerente', codigo, v.id, { decision: 'aprobado' })).status).toBe(200);
    // La etapa siguiente la abre el sistema: su borrador aún no tiene autor (lo será quien la envíe)
    expect(borrador(await ver('coord', codigo))).toMatchObject({ estado: 'borrador', autor: null });

    // Edición del líder: se aprueba a sí mismo en revisión interna (RN-07)
    const propio = await nuevoAV('lider');
    await accion('lider', propio, 'iniciar');
    await completarEtapa('lider', propio);
    await decidir('gerente', propio, borrador(await ver('lider', propio)).id, { decision: 'aprobado' });
    for (let i = 0; i < 4; i++) await completarEtapa('lider', propio);
    const edicion = borrador(await ver('lider', propio));
    expect((await decidir('lider', propio, edicion.id, { decision: 'aprobado' })).body.siguienteNivel).toBe('Aprobación Gerencia');
  });

  it('con una delegación vigente se decide en lugar de Gerencia y queda anotado', async () => {
    const codigo = await nuevoAV('realiza');
    await accion('realiza', codigo, 'iniciar');
    await completarEtapa('realiza', codigo);
    const v = borrador(await ver('realiza', codigo));
    expect((await decidir('disena', codigo, v.id, { decision: 'aprobado' })).status).toBe(403);
    const del = await sesiones.gerente.post('/api/delegaciones').send({ titularId: persona.gerente, delegadoId: persona.disena, alcance: 'piezas' });
    expect(del.status).toBe(201);
    expect((await decidir('disena', codigo, v.id, { decision: 'aprobado' })).status).toBe(200);
    const d = await ver('realiza', codigo);
    expect(d.etapas[0].versiones[0].decisiones[0]).toMatchObject({ aprobador: 'Diseñadora Prueba', por_delegacion_de: 'Gerente Prueba' });
    await sesiones.gerente.post(`/api/delegaciones/${del.body.id}/anular`).send({});
  });
});

describe('diseño desde una solicitud', () => {
  let ticket = '';
  let codigo = '';

  it('una solicitud aprobada genera trabajos y pasa a producción', async () => {
    const s = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Rosa Contadora', areaId: areas.find(a => a.codigo === 'CONT')!.id,
      titulo: 'Afiche de cierre contable', descripcion: 'Afiche con las fechas de cierre contable del mes.',
    });
    ticket = s.body.codigo;
    const cuerpo = {
      plantillaId: plantilla('DIS_IMPRESO'), ticketCodigo: ticket, titulo: 'Afiche de cierre contable',
      tipoPiezaId: pieza('impreso'), responsablePersonaId: persona.disena, datos: { medidas: 'A3', cantidad: '10' },
    };
    expect((await sesiones.disena.post('/api/trabajos').send(cuerpo)).status).toBe(409); // aún sin aprobar
    await sesiones.coord.post(`/api/tickets/${ticket}/acciones/aprobar`).send({ areaDestinoId: areas.find(a => a.codigo === 'MKT_DIS')!.id });
    const r = await sesiones.disena.post('/api/trabajos').send(cuerpo);
    expect(r.status).toBe(201);
    codigo = r.body.codigo;
    const t = (await sesiones.coord.get(`/api/tickets/${ticket}`)).body;
    expect(t.estado).toBe('en_produccion');
    expect(t.asignado_persona_id).toBe(persona.disena);
    // Un ticket puede generar varios trabajos (RF-18)
    const otro = await sesiones.disena.post('/api/trabajos').send({ ...cuerpo, plantillaId: plantilla('DIS_DIGITAL'), tipoPiezaId: pieza('digital'), datos: {}, titulo: 'Versión digital del afiche' });
    expect(otro.status).toBe(201);
    const lista = (await sesiones.coord.get('/api/trabajos').query({ ticket })).body.trabajos;
    expect(lista).toHaveLength(2);
  });

  it('Diseño registra la conformidad que el solicitante dio de palabra', async () => {
    await accion('disena', codigo, 'iniciar');
    expect((await completarEtapa('disena', codigo)).enRevision).toBe(true);
    const d = await ver('disena', codigo);
    expect(d.revision).toMatchObject({ puedeDecidir: false, puedeRegistrar: true, solicitante: 'Rosa Contadora' });
    const v = borrador(d);
    expect((await decidir('disena', codigo, v.id, { decision: 'aprobado' })).status).toBe(403);
    const r = await decidir('disena', codigo, v.id, { decision: 'aprobado', canal: 'verbal' });
    expect(r.status).toBe(200);
    const despues = await ver('disena', codigo);
    expect(despues.etapas[0].versiones[0].decisiones[0]).toMatchObject({
      aprobador: 'Rosa Contadora', registrado_por_tercero: true, canal: 'verbal', nivel_nombre: 'Validación del solicitante',
    });
    expect(etapaActual(despues).nombre).toBe('Impresión');
    expect(despues.version_final_id).toBe(v.id);
  });

  it('se cierra como entregado al registrar la instalación', async () => {
    await completarEtapa('disena', codigo); // Impresión (registro)
    const d = await ver('disena', codigo);
    const impreso = opciones.canales.find(c => c.nombre === 'Material impreso')!.id;
    const r = await terminar('disena', codigo, etapaActual(d).id, { publicacion: { tipo: 'instalado', canalId: impreso, fecha: hoy(), cantidad: 10 } });
    expect(r.body.estado).toBe('entregado');
  });

  it('la solicitud sigue en producción mientras le quede un trabajo abierto', async () => {
    expect((await sesiones.coord.get(`/api/tickets/${ticket}`)).body.estado).toBe('en_produccion');
    expect((await ver('disena', codigo)).ticket_estado).toBe('en_produccion');
  });

  it('al cerrarse el último trabajo abierto, la solicitud pasa sola a por validar', async () => {
    const lista = (await sesiones.coord.get('/api/trabajos').query({ ticket })).body.trabajos;
    const digital = lista.find((t: any) => t.codigo !== codigo).codigo;
    // El otro trabajo se descarta: como el afiche impreso sí se entregó, ya no queda nada por producir
    expect((await accion('lider', digital, 'descartar', { motivo: 'Solo se pidió el impreso' })).body.estado).toBe('descartado');
    const t = (await sesiones.coord.get(`/api/tickets/${ticket}`)).body;
    expect(t.estado).toBe('por_validar');
    expect(t.historial.at(-1).motivo).toMatch(/falta la conformidad del solicitante/);
    expect((await ver('disena', codigo)).ticket_estado).toBe('por_validar');
    // Queda lista para que Marketing registre la respuesta del solicitante
    const cierre = await sesiones.coord.post(`/api/tickets/${ticket}/acciones/validar`).send({ resultado: 'conforme', canal: 'presencial' });
    expect(cierre.body.estado).toBe('cerrado');
    expect((await sesiones.coord.get(`/api/tickets/${ticket}`)).body.historial.at(-1).motivo).toBe('Respuesta del solicitante en persona');
  });

  it('si el único trabajo se descarta, la solicitud no se entrega sola', async () => {
    const s = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Rosa Contadora', areaId: areas.find(a => a.codigo === 'CONT')!.id,
      titulo: 'Banner que ya no va', descripcion: 'Banner para una campaña que luego se canceló.',
    });
    await sesiones.coord.post(`/api/tickets/${s.body.codigo}/acciones/aprobar`).send({ areaDestinoId: areas.find(a => a.codigo === 'MKT_DIS')!.id });
    const r = await sesiones.disena.post('/api/trabajos').send({
      plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: s.body.codigo, titulo: 'Banner que ya no va',
      tipoPiezaId: pieza('digital'), responsablePersonaId: persona.disena, datos: {},
    });
    expect((await accion('lider', r.body.codigo, 'descartar', { motivo: 'Se canceló la campaña' })).body.estado).toBe('descartado');
    expect((await sesiones.coord.get(`/api/tickets/${s.body.codigo}`)).body.estado).toBe('en_produccion');
  });
});

describe('confidencial, pausa, descarte y comentarios', () => {
  let codigo = '';

  it('un trabajo confidencial no lo ven los practicantes, salvo que participen', async () => {
    codigo = await nuevoAV('realiza', { confidencial: true, titulo: 'Video sorpresa de aniversario' });
    expect((await sesiones.practi.get(`/api/trabajos/${codigo}`)).status).toBe(404);
    expect((await sesiones.practi.get('/api/trabajos')).body.trabajos.some((t: any) => t.codigo === codigo)).toBe(false);
    expect((await sesiones.realiza.put(`/api/trabajos/${codigo}`).send({ implicados: [persona.practi] })).status).toBe(200);
    expect((await sesiones.practi.get(`/api/trabajos/${codigo}`)).status).toBe(200);
    expect((await sesiones.practi.get('/api/trabajos').query({ mias: 1 })).body.trabajos.some((t: any) => t.codigo === codigo)).toBe(true);
  });

  it('se pausa y se reanuda donde estaba', async () => {
    await accion('realiza', codigo, 'iniciar');
    expect((await accion('realiza', codigo, 'pausar', { motivo: 'Esperando fecha de grabación' })).body.estado).toBe('en_pausa');
    const d = await ver('realiza', codigo);
    expect((await guardar('realiza', codigo, borrador(d).id, { contenidoTexto: 'Texto durante la pausa' })).status).toBe(409);
    expect((await accion('realiza', codigo, 'reanudar')).body.estado).toBe('en_curso');
  });

  it('los comentarios guardan a quién se menciona', async () => {
    expect((await sesiones.practi.post(`/api/trabajos/${codigo}/comentarios`).send({ cuerpo: '@coord ¿confirmas la fecha?' })).status).toBe(201);
    const d = await ver('realiza', codigo);
    expect(d.comentarios[0]).toMatchObject({ autor: 'Practicante Prueba', menciones: ['Coordinación Prueba'] });
  });

  it('descartar exige permiso y motivo; el trabajo se conserva', async () => {
    expect((await accion('practi', codigo, 'descartar', { motivo: 'Ya no va' })).status).toBe(403);
    expect((await accion('lider', codigo, 'descartar')).status).toBe(400);
    const motivo = opciones.motivos.find(m => m.tipo === 'descarte')!.id;
    expect((await accion('lider', codigo, 'descartar', { motivoId: motivo, motivo: 'Se canceló el evento' })).body.estado).toBe('descartado');
    const d = await ver('realiza', codigo);
    expect(d).toMatchObject({ estado: 'descartado', descarte_detalle: 'Se canceló el evento' });
    expect(d.etapas[0].versiones[0].estado).toBe('anulada');
    expect(d.historial.at(-1).motivo).toMatch(/^Descartado/);
  });

  it('el resumen de inicio cuenta lo que espera decisión', async () => {
    const codigoNuevo = await nuevoAV('realiza');
    await accion('realiza', codigoNuevo, 'iniciar');
    await completarEtapa('realiza', codigoNuevo);
    const r = (await sesiones.gerente.get('/api/trabajos/resumen')).body;
    expect(r.porDecidir).toBeGreaterThan(0);
    expect(r.enRevision).toBeGreaterThan(0);
  });
});

describe('trabajos hechos entre varios', () => {
  let codigo = '';

  it('el equipo se arma al crear el trabajo y se ve en las listas', async () => {
    // El responsable repetido en el equipo no cuenta dos veces
    codigo = await nuevoAV('realiza', { titulo: 'Campaña escolar entre tres', implicados: [persona.lider, persona.practi, persona.realiza, persona.practi] });
    const d = await ver('realiza', codigo);
    expect(d.participantes.map((p: any) => p.persona_id).sort()).toEqual([persona.lider, persona.practi].sort());
    expect(d.equipo).toHaveLength(2);
    const enLista = (await sesiones.coord.get('/api/trabajos')).body.trabajos.find((t: any) => t.codigo === codigo);
    expect(enLista.equipo).toEqual(d.equipo);
    // Un trabajo de una sola persona tiene el equipo vacío
    expect((await ver('realiza', await nuevoAV('realiza'))).equipo).toEqual([]);
  });

  it('cada integrante lo ve entre sus trabajos y puede avanzarlo', async () => {
    const mios = (await sesiones.practi.get('/api/trabajos').query({ mias: 1 })).body.trabajos;
    expect(mios.some((t: any) => t.codigo === codigo)).toBe(true);
    expect((await accion('practi', codigo, 'iniciar')).status).toBe(200);
    const d = await ver('practi', codigo);
    expect((await guardar('practi', codigo, borrador(d).id, { contenidoTexto: 'Guion escrito por el practicante del equipo.' })).status).toBe(200);
  });

  it('quien lleva una etapa también cuenta como parte del equipo', async () => {
    const solo = await nuevoAV('realiza', { titulo: 'Reel con edición de otra persona' });
    const d = await ver('realiza', solo);
    const edicion = d.etapas.find((e: any) => e.nombre === 'Edición');
    expect((await sesiones.realiza.put(`/api/trabajos/${solo}/etapas/${edicion.id}`).send({ responsablePersonaId: persona.lider })).status).toBe(200);
    expect((await ver('realiza', solo)).equipo).toHaveLength(1);
  });

  it('no acepta en el equipo a alguien que no existe', async () => {
    const r = await sesiones.realiza.post('/api/trabajos').send({
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Equipo con persona inexistente', tipoPiezaId: pieza('video'),
      responsablePersonaId: persona.realiza, implicados: [999999],
    });
    expect(r.status).toBe(400);
  });
});
