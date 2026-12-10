import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import sharp from 'sharp';
import { cerrarBD, iniciarBD } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';
import { esperarTareas } from '../src/services/archivo.service.js';

let app: ReturnType<typeof crearApp>;
const DEFINITIVA = 'ClaveSegura2026x';
const sesiones: Record<string, TestAgent> = {};
const persona: Record<string, number> = {};
let areas: { id: number; codigo: string }[] = [];
let tiposPieza: { id: number; grupo: string }[] = [];
let plantillas: { id: number; codigo: string }[] = [];
const RAIZ = env.archivosDir;
const ANIO = new Date().getFullYear();

const plantilla = (codigo: string) => plantillas.find(p => p.codigo === codigo)!.id;
const pieza = (grupo: string) => tiposPieza.find(t => t.grupo === grupo)!.id;
const ver = async (u: string, codigo: string) => (await sesiones[u].get(`/api/trabajos/${codigo}`)).body;
const etapaActual = (d: any) => d.etapas.find((e: any) => e.id === d.etapa_actual_id);
const borrador = (d: any) => etapaActual(d).versiones.at(-1);
const enDisco = (...partes: string[]) => path.join(RAIZ, ...partes);

/** Sube un archivo como lo hace el navegador: inicio, partes y cierre. */
async function subir(u: string, destino: object, nombre: string, contenido: Buffer, tamanoParte = 64 * 1024) {
  const inicio = await sesiones[u].post('/api/archivos/subidas').send({ nombre, tamano: contenido.length, destino });
  if (inicio.status !== 201) return inicio;
  for (let desde = 0; desde < contenido.length; desde += tamanoParte) {
    const parte = await sesiones[u].put(`/api/archivos/subidas/${inicio.body.uuid}`).query({ desde })
      .set('Content-Type', 'application/octet-stream').send(contenido.subarray(desde, desde + tamanoParte));
    if (parte.status !== 200) return parte;
  }
  return sesiones[u].post(`/api/archivos/subidas/${inicio.body.uuid}/terminar`);
}

const imagen = (color: string, ancho = 900) =>
  sharp({ create: { width: ancho, height: 600, channels: 3, background: color } }).png({ compressionLevel: 0 }).toBuffer();

async function nuevoDiseno(titulo: string, extra: object = {}) {
  const r = await sesiones.disena.post('/api/trabajos').send({
    plantillaId: plantilla('DIS_DIGITAL'), titulo, tipoPiezaId: pieza('digital'), responsablePersonaId: persona.disena, ...extra,
  });
  expect(r.status).toBe(201);
  await sesiones.disena.post(`/api/trabajos/${r.body.codigo}/acciones/iniciar`).send({});
  return r.body.codigo as string;
}

beforeAll(async () => {
  expect(RAIZ).toContain('mkt-pruebas-archivos');
  rmSync(RAIZ, { recursive: true, force: true });
  await instalarBaseDatos(await iniciarBD());
  app = crearApp();
  const cuentas: [string, string, string, string[]][] = [
    ['admin', 'Admin', 'TI', ['admin_ti']], ['coord', 'Coordinación', 'MKT', ['coordinador']],
    ['disena', 'Diseñadora', 'MKT_DIS', ['disenador']], ['realiza', 'Realizador', 'MKT_AV', ['realizador']],
    ['practi', 'Practicante', 'MKT_AV', ['practicante']], ['control', 'Controller', 'CONT', ['controller']],
    ['gerente', 'Gerente', 'GER', ['gerencia']],
  ];
  for (const [usuario, nombres, areaCodigo, roles] of cuentas) {
    const temporal = (await crearUsuario({ usuario, nombres, apellidos: 'Prueba', areaCodigo, roles })).contrasenaTemporal;
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ usuario, contrasena: temporal });
    await agente.post('/api/auth/cambiar-contrasena').send({ actual: temporal, nueva: DEFINITIVA });
    await agente.post('/api/auth/login').send({ usuario, contrasena: DEFINITIVA });
    sesiones[usuario] = agente;
    persona[usuario] = (await agente.get('/api/auth/yo')).body.usuario.persona_id;
  }
  const cat = (await sesiones.coord.get('/api/catalogos')).body;
  areas = cat.areas;
  tiposPieza = cat.tiposPieza;
  plantillas = (await sesiones.coord.get('/api/trabajos/opciones')).body.plantillas;
});

afterAll(async () => {
  await esperarTareas();
  await cerrarBD();
  rmSync(RAIZ, { recursive: true, force: true });
});

describe('almacén', () => {
  it('TI ve si el sistema puede escribir en la carpeta de archivos', async () => {
    const r = await sesiones.admin.get('/api/archivos/almacen').query({ probar: 1 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ disponible: true, almacen: 'NAS_MKT', rutaServidor: RAIZ });
    expect((await sesiones.disena.get('/api/archivos/almacen')).status).toBe(403);
  });
});

describe('subir el entregable de una etapa', () => {
  let codigo = '';
  let version = 0;
  let uuid = '';
  let png: Buffer;

  it('se sube por partes, se reanuda si hay un desfase y queda en su carpeta con su nombre', async () => {
    codigo = await nuevoDiseno('Banner Campaña Escolar ñandú');
    const d = await ver('disena', codigo);
    version = borrador(d).id;
    expect(d.permisos).toMatchObject({ subir: true, descargar: true });
    expect(d.carpeta).toBeNull();
    png = await imagen('#2f6f9f');
    const destino = { tipo: 'version', trabajo: codigo, versionId: version };

    const inicio = await sesiones.disena.post('/api/archivos/subidas').send({ nombre: 'Banner Vertical FINAL.PNG', tamano: png.length, destino });
    expect(inicio.status).toBe(201);
    const mitad = Math.floor(png.length / 2);
    const ruta = `/api/archivos/subidas/${inicio.body.uuid}`;
    const enviar = (desde: number, trozo: Buffer) =>
      sesiones.disena.put(ruta).query({ desde }).set('Content-Type', 'application/octet-stream').send(trozo);
    expect((await enviar(0, png.subarray(0, mitad))).body.recibido).toBe(mitad);
    // El navegador cree que no llegó nada: el servidor le dice desde dónde seguir
    const desfase = await enviar(0, png.subarray(0, mitad));
    expect(desfase.status).toBe(409);
    expect(desfase.body).toMatchObject({ error: 'desfase', recibido: mitad });
    expect((await sesiones.disena.get(ruta)).body).toMatchObject({ recibido: mitad, tamano: png.length });
    // Sin terminar de llegar no se puede cerrar, y nadie más puede continuar una subida ajena
    expect((await sesiones.disena.post(`${ruta}/terminar`)).status).toBe(409);
    expect((await sesiones.coord.get(ruta)).status).toBe(404);
    expect((await enviar(mitad, png.subarray(mitad))).body.recibido).toBe(png.length);
    const fin = await sesiones.disena.post(`${ruta}/terminar`);
    expect(fin.status).toBe(200);
    expect(fin.body).toMatchObject({ nombre: 'Banner Vertical FINAL.PNG', extension: 'png', tiene_miniatura: true, duplicadoDe: null });
    uuid = fin.body.uuid;

    const carpeta = `${codigo}_banner-campana-escolar-nandu`;
    expect(existsSync(enDisco(String(ANIO), 'DIS', carpeta, '1_DISENO', 'v1', `${codigo}_DISENO_v1_banner-vertical-final.png`))).toBe(true);
    expect(readdirSync(enDisco('_subiendo'))).toHaveLength(0);
    await esperarTareas();
    expect(readFileSync(enDisco(String(ANIO), 'DIS', carpeta, 'LEEME.txt'), 'utf8')).toContain('Banner Campaña Escolar ñandú');
  });

  it('aparece en la versión, con miniatura, y la ficha dice dónde está la carpeta', async () => {
    const d = await ver('disena', codigo);
    expect(borrador(d).archivos).toHaveLength(1);
    expect(borrador(d).archivos[0]).toMatchObject({ uuid, nombre: 'Banner Vertical FINAL.PNG', ancho_px: 900, alto_px: 600, subido_por: 'Diseñadora Prueba' });
    expect(d.carpeta).toContain(`${codigo}_banner-campana-escolar-nandu`);
    expect(JSON.stringify(d)).not.toContain('ruta_relativa');
    const mini = await sesiones.disena.get(`/api/archivos/${uuid}/miniatura`);
    expect(mini.status).toBe(200);
    expect(mini.headers['content-type']).toBe('image/webp');
    const original = await sesiones.disena.get(`/api/archivos/${uuid}`).buffer(true).parse((res, cb) => {
      const trozos: Buffer[] = [];
      res.on('data', (t: Buffer) => trozos.push(t)).on('end', () => cb(null, Buffer.concat(trozos)));
    });
    expect(original.headers['content-disposition']).toContain('inline');
    expect(Buffer.compare(original.body, png)).toBe(0);
    const rango = await sesiones.disena.get(`/api/archivos/${uuid}`).set('Range', 'bytes=0-9');
    expect(rango.status).toBe(206);
  });

  it('ver no es descargar: quien solo lee ve la pieza pero no baja el original', async () => {
    expect((await sesiones.control.get(`/api/archivos/${uuid}`)).status).toBe(200);
    expect((await sesiones.control.get(`/api/archivos/${uuid}`).query({ descargar: 1 })).status).toBe(403);
    const baja = await sesiones.disena.get(`/api/archivos/${uuid}`).query({ descargar: 1 });
    expect(baja.headers['content-disposition']).toContain('attachment');
    expect((await request(app).get(`/api/archivos/${uuid}`)).status).toBe(401);
    // Solo la descarga del original queda en la auditoría; verlo en pantalla o un intento rechazado, no
    const ev = await sesiones.control.get('/api/auditoria/eventos?tipo=descarga_archivo');
    expect(ev.body.registros).toHaveLength(1);
  });

  it('rechaza programas, archivos vacíos, demasiado grandes y a quien no participa', async () => {
    const destino = { tipo: 'version', trabajo: codigo, versionId: version };
    const inicio = (u: string, nombre: string, tamano: number, d: object = destino) =>
      sesiones[u].post('/api/archivos/subidas').send({ nombre, tamano, destino: d });
    expect((await inicio('disena', 'instalador.exe', 100)).status).toBe(400);
    expect((await inicio('disena', 'vacio.png', 0)).status).toBe(400);
    expect((await inicio('disena', 'enorme.mov', 9000 * 1024 * 1024)).status).toBe(400);
    expect((await inicio('practi', 'ajeno.png', 100)).status).toBe(403); // puede editar, pero no participa de este trabajo
    expect((await inicio('gerente', 'ajeno.png', 100)).status).toBe(403); // sin permiso de subir
    expect((await inicio('disena', 'x.png', 100, { tipo: 'version', trabajo: codigo, versionId: 999999 })).status).toBe(404);
    // Enviar más bytes que los declarados no pasa
    const corto = await inicio('disena', 'corto.png', 10);
    const r = await sesiones.disena.put(`/api/archivos/subidas/${corto.body.uuid}`).query({ desde: 0 })
      .set('Content-Type', 'application/octet-stream').send(Buffer.alloc(50));
    expect(r.status).toBe(400);
    expect((await sesiones.disena.delete(`/api/archivos/subidas/${corto.body.uuid}`)).status).toBe(200);
    expect(readdirSync(enDisco('_subiendo'))).toHaveLength(0);
  });

  it('avisa si el mismo archivo ya está en otro trabajo', async () => {
    const otro = await nuevoDiseno('Otra pieza con el mismo arte');
    const d = await ver('disena', otro);
    const r = await subir('disena', { tipo: 'version', trabajo: otro, versionId: borrador(d).id }, 'copia.png', png);
    expect(r.status).toBe(200);
    expect(r.body.duplicadoDe).toMatchObject({ nombre: 'Banner Vertical FINAL.PNG', trabajo: codigo });
  });

  it('un archivo se puede quitar del borrador: pasa a la papelera, no se borra', async () => {
    const extra = await subir('disena', { tipo: 'version', trabajo: codigo, versionId: version }, 'descartar.png', await imagen('#aa3333'));
    expect(extra.status).toBe(200);
    expect(borrador(await ver('disena', codigo)).archivos).toHaveLength(2);
    expect((await sesiones.realiza.delete(`/api/archivos/${extra.body.uuid}`)).status).toBe(403);
    expect((await sesiones.disena.delete(`/api/archivos/${extra.body.uuid}`)).status).toBe(200);
    expect(borrador(await ver('disena', codigo)).archivos).toHaveLength(1);
    expect((await sesiones.disena.get(`/api/archivos/${extra.body.uuid}`)).status).toBe(404);
    const mes = readdirSync(enDisco('_papelera'))[0];
    expect(readdirSync(enDisco('_papelera', mes)).some(n => n.endsWith('descartar.png'))).toBe(true);
  });

  it('con el archivo subido la etapa se envía sin enlace; una vez enviada no admite cambios', async () => {
    const e = etapaActual(await ver('disena', codigo));
    const r = await sesiones.disena.post(`/api/trabajos/${codigo}/etapas/${e.id}/terminar`).send({});
    expect(r.status).toBe(200);
    expect(r.body.enRevision).toBe(true);
    expect((await subir('disena', { tipo: 'version', trabajo: codigo, versionId: version }, 'tarde.png', png)).status).toBe(409);
    expect((await sesiones.disena.delete(`/api/archivos/${uuid}`)).status).toBe(409);
    const pendientes = (await sesiones.disena.get('/api/trabajos/pendientes')).body.pendientes;
    expect(pendientes.find((p: any) => p.codigo === codigo).archivos[0].uuid).toBe(uuid);
  });

  it('sin archivo ni enlace, una etapa que lo exige no se puede terminar', async () => {
    const vacio = await nuevoDiseno('Pieza todavía sin arte');
    const e = etapaActual(await ver('disena', vacio));
    const r = await sesiones.disena.post(`/api/trabajos/${vacio}/etapas/${e.id}/terminar`).send({});
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toContain('Suba el archivo');
  });

  it('la evidencia de WhatsApp queda unida a la decisión y la versión aprobada se copia a FINAL', async () => {
    const destino = { tipo: 'evidencia', trabajo: codigo, versionId: version };
    expect((await subir('disena', destino, 'conformidad.docx', Buffer.from('texto'))).status).toBe(400);
    const captura = await subir('disena', destino, 'Captura WhatsApp.png', await imagen('#22aa55', 400));
    expect(captura.status).toBe(200);
    const decidir = (u: string, datos: object) => sesiones[u].post(`/api/trabajos/${codigo}/versiones/${version}/decision`).send(datos);
    // La evidencia es de quien la subió y solo acompaña una decisión de otra persona
    expect((await decidir('coord', { decision: 'aprobado', evidenciaUuid: captura.body.uuid })).status).toBe(400);
    // El trabajo no nació de una solicitud: la conformidad la da quien coordina, y hay que decir quién
    expect((await ver('disena', codigo)).revision.aprobadores).toEqual([expect.objectContaining({ id: persona.coord })]);
    expect((await decidir('disena', { decision: 'aprobado', canal: 'whatsapp', evidenciaUuid: captura.body.uuid })).status).toBe(400);
    expect((await decidir('disena', { decision: 'aprobado', canal: 'whatsapp', enNombreDePersonaId: persona.gerente, evidenciaUuid: captura.body.uuid })).status).toBe(400);
    const r = await decidir('disena', { decision: 'aprobado', canal: 'whatsapp', enNombreDePersonaId: persona.coord, evidenciaUuid: captura.body.uuid });
    expect(r.status).toBe(200);
    const d = await ver('disena', codigo);
    expect(d.etapas[0].versiones[0].decisiones[0]).toMatchObject({ canal: 'whatsapp', evidencia: { uuid: captura.body.uuid, nombre: 'Captura WhatsApp.png' } });
    expect((await sesiones.control.get(`/api/archivos/${captura.body.uuid}`)).status).toBe(200);
    expect((await sesiones.disena.delete(`/api/archivos/${captura.body.uuid}`)).status).toBe(409);
    expect(d.version_final_id).toBe(version);

    await esperarTareas();
    const carpeta = enDisco(String(ANIO), 'DIS', `${codigo}_banner-campana-escolar-nandu`);
    expect(readdirSync(path.join(carpeta, 'FINAL'))).toEqual([`${codigo}_FINAL_banner-campana-escolar-nandu.png`]);
    expect(readdirSync(path.join(carpeta, 'EVIDENCIAS'))).toHaveLength(1);
    expect(readFileSync(path.join(carpeta, 'LEEME.txt'), 'utf8')).toContain('Estado: En curso');
  });

  it('si el título cambia, la carpeta del trabajo sigue siendo la misma', async () => {
    const otro = await nuevoDiseno('Volante de campaña');
    const v1 = borrador(await ver('disena', otro)).id;
    await subir('disena', { tipo: 'version', trabajo: otro, versionId: v1 }, 'a.png', await imagen('#111111', 300));
    await sesiones.disena.put(`/api/trabajos/${otro}`).send({ titulo: 'Volante renombrado después' });
    await subir('disena', { tipo: 'version', trabajo: otro, versionId: v1 }, 'b.png', await imagen('#222222', 300));
    const carpetas = readdirSync(enDisco(String(ANIO), 'DIS')).filter(n => n.startsWith(otro));
    expect(carpetas).toEqual([`${otro}_volante-de-campana`]);
    expect(readdirSync(enDisco(String(ANIO), 'DIS', carpetas[0], '1_DISENO', 'v1')).sort())
      .toEqual([`${otro}_DISENO_v1_a.png`, `${otro}_DISENO_v1_b.png`]);
  });
});

describe('confidencialidad y otras etapas', () => {
  it('los archivos de un trabajo confidencial no los ve quien no participa', async () => {
    const codigo = await nuevoDiseno('Pieza reservada de Gerencia', { confidencial: true });
    const v = borrador(await ver('disena', codigo)).id;
    const r = await subir('disena', { tipo: 'version', trabajo: codigo, versionId: v }, 'reservado.png', await imagen('#553399', 300));
    expect(r.status).toBe(200);
    expect((await sesiones.practi.get(`/api/archivos/${r.body.uuid}`)).status).toBe(404);
    expect((await sesiones.practi.get(`/api/archivos/${r.body.uuid}/miniatura`)).status).toBe(404);
    expect((await sesiones.coord.get(`/api/archivos/${r.body.uuid}`)).status).toBe(200);
  });

  it('las etapas de registro no llevan archivos; el guion sí puede llevar adjuntos', async () => {
    const r = await sesiones.realiza.post('/api/trabajos').send({
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Reel de plantillas', tipoPiezaId: pieza('video'), responsablePersonaId: persona.realiza,
    });
    const codigo = r.body.codigo;
    await sesiones.realiza.post(`/api/trabajos/${codigo}/acciones/iniciar`).send({});
    const guion = borrador(await ver('realiza', codigo)).id;
    const pdf = await subir('realiza', { tipo: 'version', trabajo: codigo, versionId: guion }, 'Referencias.pdf', Buffer.from('%PDF-1.4 prueba'));
    expect(pdf.status).toBe(200);
    expect(pdf.body.tiene_miniatura).toBe(false);
    expect(existsSync(enDisco(String(ANIO), 'AV', `${codigo}_reel-de-plantillas`, '1_GUION', 'v1', `${codigo}_GUION_v1_referencias.pdf`))).toBe(true);
  });
});

describe('adjuntos de una solicitud', () => {
  it('Marketing adjunta referencias a la solicitud y quedan en su carpeta', async () => {
    const s = await sesiones.coord.post('/api/tickets').send({
      origen: 'verbal', solicitanteNombre: 'Rosa Contadora', areaId: areas.find(a => a.codigo === 'CONT')!.id,
      titulo: 'Afiche de cierre contable', descripcion: 'Afiche con las fechas de cierre contable del mes.',
    });
    expect(s.status).toBe(201);
    const ticket = s.body.codigo as string;
    const r = await subir('coord', { tipo: 'ticket', ticket }, 'Logo del área.png', await imagen('#cc8800', 300));
    expect(r.status).toBe(200);
    const t = (await sesiones.coord.get(`/api/tickets/${ticket}`)).body;
    expect(t.puedeAdjuntar).toBe(true);
    expect(t.archivos).toHaveLength(1);
    expect(t.archivos[0]).toMatchObject({ nombre: 'Logo del área.png', tiene_miniatura: true });
    expect(existsSync(enDisco('Solicitudes', String(ANIO), ticket, `${ticket}_logo-del-area.png`))).toBe(true);
    expect((await sesiones.control.get(`/api/archivos/${r.body.uuid}`)).status).toBe(200);
    expect((await sesiones.coord.delete(`/api/archivos/${r.body.uuid}`)).status).toBe(200);
    expect((await sesiones.coord.get(`/api/tickets/${ticket}`)).body.archivos).toHaveLength(0);
  });
});

describe('lo que adjunta y responde el solicitante (sin cuenta)', () => {
  let codigo = '';
  let clave = '';
  const adjuntar = (nombre: string, contenido: Buffer, conClave = clave, cod = codigo) =>
    request(app).post(`/api/publico/solicitudes/${cod}/adjuntos`)
      .set('Content-Type', 'application/octet-stream').set('X-Clave', conClave).set('X-Nombre', encodeURIComponent(nombre)).send(contenido);
  const responder = (cuerpo: object) => request(app).post(`/api/publico/solicitudes/${codigo}/respuesta`).send(cuerpo);
  const consulta = async () => (await request(app).get(`/api/publico/solicitudes/${codigo}`)).body;

  it('al enviar la solicitud puede adjuntar una imagen de referencia', async () => {
    const r = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Rosa de Admisión', areaId: areas.find(a => a.codigo === 'CONT')!.id,
      titulo: 'Afiche de campaña de invierno', descripcion: 'Necesitamos un afiche como el de la referencia adjunta.',
    });
    expect(r.status).toBe(201);
    ({ codigo, clave } = r.body);
    const subida = await adjuntar('Referencia Afiche.png', await imagen('#3366aa'));
    expect(subida.status).toBe(201);
    expect(subida.body.nombre).toBe('Referencia Afiche.png');
    expect(existsSync(enDisco('Solicitudes', String(ANIO), codigo, `${codigo}_referencia-afiche.png`))).toBe(true);
    expect(readdirSync(enDisco('_subiendo')).filter(n => n.startsWith('solicitante-'))).toEqual([]);

    // Marketing la ve entre los adjuntos, con miniatura y a nombre del solicitante
    const d = (await sesiones.coord.get(`/api/tickets/${codigo}`)).body;
    expect(d.archivos).toHaveLength(1);
    expect(d.archivos[0]).toMatchObject({ nombre: 'Referencia Afiche.png', subido_por: 'Solicitante', tiene_miniatura: true });
    expect((await sesiones.coord.get(`/api/archivos/${d.archivos[0].uuid}`)).status).toBe(200);
    // Sin sesión nadie puede abrir el archivo
    expect((await request(app).get(`/api/archivos/${d.archivos[0].uuid}`)).status).toBe(401);
  });

  it('solo acepta imágenes o PDF de verdad, livianos, y con el enlace personal', async () => {
    const png = await imagen('#aa3333');
    expect((await adjuntar('foto.png', png, 'clave-que-no-es-la-suya')).status).toBe(403);
    expect((await adjuntar('foto.png', png, clave, 'TK-2026-09999')).status).toBe(403);
    expect((await request(app).post(`/api/publico/solicitudes/${codigo}/adjuntos`).set('X-Nombre', 'foto.png').send(png)).status).toBe(400);
    expect((await adjuntar('programa.exe', png)).status).toBe(400);
    expect((await adjuntar('pagina.html', Buffer.from('<script>alert(1)</script>'))).status).toBe(400);
    expect((await adjuntar('dibujo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status).toBe(400);
    // Un programa disfrazado de imagen: el contenido no corresponde a la extensión
    const disfrazado = await adjuntar('foto.png', Buffer.from('MZ esto no es una imagen'));
    expect(disfrazado.status).toBe(400);
    expect(disfrazado.body.mensaje).toMatch(/no es una imagen/);
    expect((await adjuntar('vacio.png', Buffer.alloc(0))).status).toBe(400);
    const pesado = await adjuntar('pesado.png', Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]));
    expect(pesado.status).toBe(413);
    expect((await adjuntar('../../fuera.png', png)).status).toBe(201);
    expect(existsSync(enDisco('Solicitudes', String(ANIO), codigo, `${codigo}_fuera.png`))).toBe(true);
    expect((await adjuntar('documento.pdf', Buffer.from('%PDF-1.4\n%prueba\n'))).status).toBe(201);
    // Nada de lo rechazado quedó guardado
    expect((await sesiones.coord.get(`/api/tickets/${codigo}`)).body.archivos).toHaveLength(3);
    expect(readdirSync(enDisco('_subiendo')).filter(n => n.startsWith('solicitante-'))).toEqual([]);
  });

  it('responde con texto e imagen cuando Marketing le pide más información', async () => {
    // Todavía nadie le pidió nada: no hay qué responder
    expect((await consulta()).puedeResponder).toBe(false);
    expect((await responder({ clave, respuesta: 'Aquí va la información' })).status).toBe(409);

    expect((await sesiones.coord.post(`/api/tickets/${codigo}/acciones/pedir_info`).send({ motivo: '¿Qué medidas debe tener el afiche?' })).status).toBe(200);
    const c = await consulta();
    expect(c).toMatchObject({ estado: 'requiere_info', puedeResponder: true, mensaje: '¿Qué medidas debe tener el afiche?' });

    expect((await responder({ clave: 'otra-clave-cualquiera', respuesta: 'Soy otra persona' })).status).toBe(403);
    // Sin texto y sin adjuntar nada nuevo no hay respuesta (lo adjuntado antes de la pregunta no cuenta)
    expect((await responder({ clave })).status).toBe(400);
    expect((await responder({ clave, respuesta: '  ' })).status).toBe(400);

    expect((await adjuntar('medidas.jpg', await sharp({ create: { width: 300, height: 200, channels: 3, background: '#eeeeee' } }).jpeg().toBuffer())).status).toBe(201);
    const r = await responder({ clave, respuesta: 'Tamaño A3, vertical. Adjunto el boceto.' });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('por_aprobar');
    expect(await consulta()).toMatchObject({ estado: 'por_aprobar', puedeResponder: false, mensaje: null });

    const d = (await sesiones.coord.get(`/api/tickets/${codigo}`)).body;
    expect(d.historial.at(-1).motivo).toBe('Respuesta del solicitante desde su enlace: Tamaño A3, vertical. Adjunto el boceto. (adjuntó un archivo)');
    expect(d.historial.at(-1).usuario).toBeNull();
    expect(d.archivos).toHaveLength(4);
    // Ya respondida, no se responde dos veces
    expect((await responder({ clave, respuesta: 'Otra vez' })).status).toBe(409);
  });

  it('puede responder solo con una imagen, sin escribir nada', async () => {
    await sesiones.coord.post(`/api/tickets/${codigo}/acciones/pedir_info`).send({ motivo: 'Falta el logo de la campaña.' });
    expect((await adjuntar('logo.webp', await sharp({ create: { width: 200, height: 200, channels: 3, background: '#00aa88' } }).webp().toBuffer())).status).toBe(201);
    const r = await responder({ clave });
    expect(r.status).toBe(200);
    const d = (await sesiones.coord.get(`/api/tickets/${codigo}`)).body;
    expect(d.historial.at(-1).motivo).toBe('Respuesta del solicitante desde su enlace (adjuntó un archivo)');
  });

  it('tiene un tope de archivos y deja de aceptar cuando Marketing ya tomó la solicitud', async () => {
    const png = await imagen('#555555', 200);
    for (let n = 6; n <= 10; n++) expect((await adjuntar(`extra-${n}.png`, png)).status).toBe(201);
    const tope = await adjuntar('una-mas.png', png);
    expect(tope.status).toBe(409);
    expect(tope.body.mensaje).toMatch(/hasta 10 archivos/);
    // Marketing puede quitar uno (pasa a la papelera) y entonces el solicitante puede adjuntar otro
    const quitar = async (nombre: string) => {
      const a = (await sesiones.coord.get(`/api/tickets/${codigo}`)).body.archivos.find((x: any) => x.nombre === nombre);
      return sesiones.coord.delete(`/api/archivos/${a.uuid}`);
    };
    expect((await quitar('extra-6.png')).status).toBe(200);
    expect((await adjuntar('reemplazo.jpg', await sharp({ create: { width: 300, height: 200, channels: 3, background: '#113355' } }).jpeg().toBuffer())).status).toBe(201);
    // Recién guardado y con su miniatura hecha, se puede quitar enseguida (el archivo no queda bloqueado)
    expect((await quitar('reemplazo.jpg')).status).toBe(200);
    expect((await sesiones.coord.get(`/api/tickets/${codigo}`)).body.archivos).toHaveLength(9);

    const otra = await request(app).post('/api/publico/solicitudes').send({
      solicitanteNombre: 'Rosa de Admisión', areaId: areas.find(a => a.codigo === 'CONT')!.id,
      titulo: 'Volante para la feria', descripcion: 'Un volante sencillo para repartir en la feria.',
    });
    expect((await sesiones.coord.post(`/api/tickets/${otra.body.codigo}/acciones/aprobar`).send({ areaDestinoId: areas.find(a => a.codigo === 'MKT_DIS')!.id })).status).toBe(200);
    const tarde = await adjuntar('tarde.png', png, otra.body.clave, otra.body.codigo);
    expect(tarde.status).toBe(409);
    expect(tarde.body.mensaje).toMatch(/ya no admite/);
  });
});

describe('limpieza', () => {
  it('una evidencia recién subida no se toca aunque todavía no respalde una decisión', async () => {
    const c = await nuevoDiseno('Pieza con evidencia pendiente');
    const v = borrador(await ver('disena', c));
    await subir('disena', { tipo: 'version', trabajo: c, versionId: v.id }, 'arte.png', await imagen('#445566', 300));
    await sesiones.disena.post(`/api/trabajos/${c}/etapas/${etapaActual(await ver('disena', c)).id}/terminar`).send({});
    const captura = await subir('disena', { tipo: 'evidencia', trabajo: c, versionId: v.id }, 'captura.png', await imagen('#778899', 300));
    expect(captura.status).toBe(200);
    const { limpiarSubidasAbandonadas } = await import('../src/services/archivo.service.js');
    await limpiarSubidasAbandonadas();
    expect((await sesiones.disena.get(`/api/archivos/${captura.body.uuid}`)).status).toBe(200);
  });
});

describe('actividades', () => {
  const HOY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const mas = (dias: number) => { const d = new Date(`${HOY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
  let tipos: { id: number; codigo: string }[] = [];
  const tipoDe = (codigo: string) => tipos.find(t => t.codigo === codigo)!.id;
  const semana = (u: string, extra: object = {}) => sesiones[u].get('/api/actividades').query({ desde: mas(-1), hasta: mas(10), ...extra });
  let grabacion: number;
  let plan: number;

  it('ofrece los tipos de actividad y los lugares registrados', async () => {
    const r = await sesiones.realiza.get('/api/actividades/opciones');
    expect(r.status).toBe(200);
    tipos = r.body.tipos;
    expect(tipos.map(t => t.codigo)).toEqual(expect.arrayContaining(['GRABACION', 'REUNION', 'EVENTO', 'MATERIAL', 'APOYO', 'GESTION_PROV']));
    expect(r.body.lugares).toEqual([]);
  });

  it('registra una grabación hecha, con sus horas, lugar y participantes', async () => {
    const base = { tipoActividadId: tipoDe('GRABACION'), titulo: 'Grabación testimonios de pacientes', fecha: HOY, estado: 'realizada' };
    // Una grabación necesita lugar; lo realizado necesita duración y no puede ser a futuro
    expect((await sesiones.realiza.post('/api/actividades').send({ ...base, horaInicio: '09:00', horaFin: '12:30' })).body.mensaje).toContain('dónde');
    expect((await sesiones.realiza.post('/api/actividades').send({ ...base, lugarTexto: 'Parque Kennedy' })).body.mensaje).toContain('cuánto duró');
    expect((await sesiones.realiza.post('/api/actividades').send({ ...base, lugarTexto: 'Parque Kennedy', horaInicio: '12:00', horaFin: '09:00' })).status).toBe(400);
    expect((await sesiones.realiza.post('/api/actividades').send({ ...base, fecha: mas(2), lugarTexto: 'Parque Kennedy', duracionMin: 60 })).body.mensaje).toContain('futura');

    const r = await sesiones.realiza.post('/api/actividades').send({
      ...base, horaInicio: '09:00', horaFin: '12:30', lugarTexto: 'Parque Kennedy', guardarLugar: true,
      participantes: [persona.practi, persona.realiza], otrasPersonas: 'Dra. Pérez (testimonio)',
    });
    expect(r.status).toBe(201);
    grabacion = r.body.id;
    expect(r.body).toMatchObject({
      estado: 'realizada', duracion_min: 210, hora_inicio: '09:00', hora_fin: '12:30', lugar: 'Parque Kennedy', lugar_texto: null,
      responsable_persona_id: persona.realiza, otras_personas: 'Dra. Pérez (testimonio)', puedeEditar: true,
    });
    // El responsable no se repite como participante
    expect(r.body.participantes).toEqual([expect.objectContaining({ persona_id: persona.practi })]);
    // El lugar quedó registrado para la próxima vez
    expect((await sesiones.realiza.get('/api/actividades/opciones')).body.lugares).toEqual([expect.objectContaining({ nombre: 'Parque Kennedy' })]);
  });

  it('las horas cuentan para cada persona que participó', async () => {
    const r = await semana('coord');
    expect(r.status).toBe(200);
    expect(r.body.actividades.find((a: any) => a.id === grabacion)).toMatchObject({ tipo_codigo: 'GRABACION', fecha: HOY });
    const horas = Object.fromEntries(r.body.horas.map((h: any) => [h.persona_id, h.realizadas_min]));
    expect(horas[persona.realiza]).toBe(210);
    expect(horas[persona.practi]).toBe(210);
    // Filtro por persona: lo que lleva o en lo que participa
    expect((await semana('coord', { persona: persona.practi })).body.actividades.map((a: any) => a.id)).toContain(grabacion);
    expect((await semana('coord', { persona: persona.disena })).body.actividades).toHaveLength(0);
  });

  it('plan semanal: se programa una grabación y luego se marca como hecha o se cancela', async () => {
    const r = await sesiones.coord.post('/api/actividades').send({
      tipoActividadId: tipoDe('GRABACION'), titulo: 'Grabación reel de ortodoncia', fecha: mas(3), estado: 'programada', horaInicio: '15:00', horaFin: '17:00',
      sedeId: (await sesiones.coord.get('/api/catalogos')).body.sedes[0].id, responsablePersonaId: persona.realiza, participantes: [persona.practi],
    });
    expect(r.status).toBe(201);
    plan = r.body.id;
    expect(r.body).toMatchObject({ estado: 'programada', responsable_persona_id: persona.realiza, duracion_min: 120 });
    const programadas = await semana('realiza', { estado: 'programada', tipo: tipoDe('GRABACION') });
    expect(programadas.body.actividades.map((a: any) => a.id)).toEqual([plan]);
    expect(programadas.body.horas.find((h: any) => h.persona_id === persona.practi)).toMatchObject({ programadas_min: 120, realizadas_min: 0 });

    const cuerpo = { tipoActividadId: tipoDe('GRABACION'), titulo: 'Grabación reel de ortodoncia', fecha: mas(3), horaInicio: '15:00', horaFin: '17:00',
      sedeId: r.body.sede_id, participantes: [persona.practi] };
    // Quien no participa no la cambia; quien participa sí; nadie la da por hecha antes de la fecha
    expect((await sesiones.disena.put(`/api/actividades/${plan}`).send({ ...cuerpo, estado: 'cancelada' })).status).toBe(403);
    expect((await sesiones.practi.put(`/api/actividades/${plan}`).send({ ...cuerpo, estado: 'realizada' })).body.mensaje).toContain('futura');
    const cancelada = await sesiones.practi.put(`/api/actividades/${plan}`).send({ ...cuerpo, estado: 'cancelada', motivoCancelacion: 'El doctor no pudo' });
    expect(cancelada.status).toBe(200);
    expect(cancelada.body).toMatchObject({ estado: 'cancelada', motivo_cancelacion: 'El doctor no pudo', responsable_persona_id: persona.realiza });
    // Lo cancelado no suma horas
    expect((await semana('coord')).body.horas.find((h: any) => h.persona_id === persona.practi)).toMatchObject({ programadas_min: 0, realizadas_min: 210 });
  });

  it('solo quien dirige registra a nombre de otra persona, y quien no registra actividades no puede crearlas', async () => {
    const cuerpo = { tipoActividadId: tipoDe('REUNION'), titulo: 'Reunión de pauta semanal', fecha: HOY, estado: 'realizada', duracionMin: 45 };
    expect((await sesiones.disena.post('/api/actividades').send({ ...cuerpo, responsablePersonaId: persona.realiza })).status).toBe(403);
    expect((await sesiones.control.post('/api/actividades').send(cuerpo)).status).toBe(403);
    expect((await sesiones.coord.post('/api/actividades').send({ ...cuerpo, responsablePersonaId: persona.control })).status).toBe(400);
    const r = await sesiones.disena.post('/api/actividades').send({ ...cuerpo, participantes: [persona.coord] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ responsable_persona_id: persona.disena, duracion_min: 45, hora_inicio: null });
    // Controller la ve (solo lectura)
    const vista = (await semana('control')).body;
    expect(vista.puedeRegistrar).toBe(false);
    expect(vista.actividades.find((a: any) => a.id === r.body.id)).toMatchObject({ puedeEditar: false });
  });

  it('una actividad confidencial solo la ven quienes participan y quien tiene el permiso', async () => {
    const r = await sesiones.realiza.post('/api/actividades').send({
      tipoActividadId: tipoDe('REUNION'), titulo: 'Reunión campaña reservada', fecha: HOY, estado: 'realizada', duracionMin: 30, confidencial: true,
    });
    expect(r.status).toBe(201);
    const ids = async (u: string) => (await semana(u)).body.actividades.map((a: any) => a.id);
    expect(await ids('realiza')).toContain(r.body.id);
    expect(await ids('control')).toContain(r.body.id);
    expect(await ids('disena')).not.toContain(r.body.id);
    expect(await ids('practi')).not.toContain(r.body.id);
    expect((await sesiones.disena.put(`/api/actividades/${r.body.id}`).send({
      tipoActividadId: tipoDe('REUNION'), titulo: 'Intento', fecha: HOY, estado: 'realizada', duracionMin: 30 })).status).toBe(404);
  });

  it('se puede unir a un trabajo y consultarla desde ahí', async () => {
    const trabajo = await nuevoDiseno('Afiche campaña escolar');
    const r = await sesiones.disena.post('/api/actividades').send({
      tipoActividadId: tipoDe('GESTION_PROV'), titulo: 'Coordinación con la imprenta', fecha: HOY, estado: 'realizada', horaInicio: '10:00', horaFin: '10:40', trabajoCodigo: trabajo,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ trabajo_codigo: trabajo, trabajo_titulo: 'Afiche campaña escolar', duracion_min: 40 });
    expect((await semana('coord', { trabajo })).body.actividades.map((a: any) => a.id)).toEqual([r.body.id]);
    expect((await sesiones.disena.post('/api/actividades').send({
      tipoActividadId: tipoDe('REUNION'), titulo: 'Con trabajo inexistente', fecha: HOY, estado: 'realizada', duracionMin: 10, trabajoCodigo: 'TR-2026-09999' })).status).toBe(404);
  });
});
