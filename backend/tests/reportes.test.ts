import { rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cerrarBD, iniciarBD } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { instalarBaseDatos } from '../src/config/instalacion.js';
import { crearApp } from '../src/app.js';
import { crearUsuario } from '../src/services/usuario.service.js';
import { esperarTareas } from '../src/services/archivo.service.js';
import { Agente, CUENTAS, cargarDatosPrueba, type Informe } from '../src/scripts/datos_prueba.js';

/**
 * El resumen por persona se prueba sobre los datos de prueba completos: el mismo recorrido
 * que usa el ambiente de pruebas (solicitudes, trabajos, versiones, decisiones y actividades).
 */
let servidor: Server;
let informe: Informe;
const CONTRASENA = 'ClaveSegura2026x';
const dia = (mas: number) => new Date(Date.now() + mas * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
const PERIODO = `desde=${dia(-2)}&hasta=${dia(7)}`;
const s = (cuenta: string) => informe.sesiones[cuenta];
const resumen = async (quien: string, deQuien: string, periodo = PERIODO) =>
  s(quien).get(`/reportes/personas/${s(deQuien).personaId}?${periodo}`);

beforeAll(async () => {
  expect(env.archivosDir).toContain('mkt-pruebas-archivos');
  rmSync(env.archivosDir, { recursive: true, force: true });
  await instalarBaseDatos(await iniciarBD());
  servidor = crearApp().listen(0, '127.0.0.1');
  await new Promise<void>(listo => servidor.once('listening', () => listo()));
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  for (const c of CUENTAS) {
    const { contrasenaTemporal } = await crearUsuario({ usuario: c.usuario, nombres: c.nombres, apellidos: c.apellidos, areaCodigo: c.areaCodigo, roles: c.roles });
    const a = new Agente(base);
    await a.post('/auth/login', { usuario: c.usuario, contrasena: contrasenaTemporal });
    await a.post('/auth/cambiar-contrasena', { actual: contrasenaTemporal, nueva: CONTRASENA });
  }
  informe = await cargarDatosPrueba(base, CONTRASENA, () => {});
});

afterAll(async () => {
  await new Promise<void>(listo => { servidor.close(() => listo()); servidor.closeAllConnections(); });
  await esperarTareas();
  await cerrarBD();
  rmSync(env.archivosDir, { recursive: true, force: true });
});

describe('datos de prueba', () => {
  it('el recorrido completo se carga sin pasos fallidos', () => {
    expect(informe.pasos.filter(p => !p.ok)).toEqual([]);
    expect(Object.keys(informe.solicitudes)).toHaveLength(12);
    expect(Object.keys(informe.trabajos)).toHaveLength(11);
  });
});

describe('resumen por persona', () => {
  it('cuenta los trabajos, versiones, publicaciones, actividades y solicitudes de quien diseña', async () => {
    const r = await resumen('gerencia', 'disena');
    expect(r.status).toBe(200);
    const t = r.body.totales;
    expect(r.body.persona.nombre).toBe('Diana Pruebas Diseño');
    expect(t.trabajos).toEqual({ participa: 6, responsable: 6, terminados: 3, descartados: 0, abiertos: 3 });
    // Cuatro diseños enviados: tres aprobados y uno al que le pidieron cambios; la impresión es un paso, no una versión
    expect(t.versiones).toEqual({ enviadas: 4, aprobadas: 3, conCambios: 1, enRevision: 0, pasosRegistrados: 1 });
    expect(t.publicaciones).toEqual({ total: 3, porTipo: { instalado: 1, publicado: 2 } });
    expect(t.actividades.realizadas).toBe(2);
    expect(t.actividades.minutos).toBe(85);
    expect(t.actividades.programadas).toBe(1);
    expect(t.solicitudes).toEqual({ asignadas: 4, cerradas: 1, registradas: 0 });
    // Anotó la conformidad que dos solicitantes le dieron de palabra y por correo: no son decisiones suyas
    expect(t.decisiones.total).toBe(0);
    expect(t.decisiones.anotoDeOtros).toBe(2);

    expect(r.body.trabajos).toHaveLength(6);
    expect(r.body.trabajos.find((x: any) => x.codigo === informe.trabajos.afiche.codigo)).toMatchObject({ estado: 'entregado', es_responsable: true, terminado_en_periodo: true });
    expect(r.body.versiones.find((x: any) => x.codigo === informe.trabajos.banner.codigo)).toMatchObject({ etapa: 'Diseño', numero: 1, estado: 'observada' });
    expect(r.body.publicaciones.map((x: any) => x.canal).sort()).toEqual(['Material impreso', 'Pantallas en sede', 'Uso interno de áreas']);
    expect(r.body.trabajos[0]).not.toHaveProperty('persona_id');
  });

  it('cada versión, decisión y publicación dice qué versión abrir para ver lo que se envió', async () => {
    const r = (await resumen('gerencia', 'disena')).body;
    const banner = r.versiones.find((x: any) => x.codigo === informe.trabajos.banner.codigo);
    const ficha = (await s('gerencia').get(`/trabajos/${banner.codigo}`)).body;
    const version = ficha.etapas.flatMap((e: any) => e.versiones).find((v: any) => v.id === banner.version_id);
    expect(version).toMatchObject({ numero: 1, estado: 'observada' });
    expect(version.archivos.length).toBeGreaterThan(0);
    // La decisión apunta a la misma versión que se revisó
    const decision = (await resumen('gerencia', 'coordina')).body.decisiones.find((d: any) => d.sobre === 'pieza' && d.codigo === banner.codigo);
    expect(decision).toMatchObject({ version_id: banner.version_id, decision: 'observado' });
    expect(decision.comentario).toBeTruthy();
    expect(r.publicaciones[0]).toHaveProperty('version_id');
    expect(r.publicaciones[0]).toHaveProperty('enlace');
  });

  it('cuenta las decisiones de Gerencia, también la que otra persona anotó en su nombre', async () => {
    const r = await resumen('gerencia', 'gerencia');
    expect(r.body.totales.decisiones).toEqual({
      total: 8, aprobo: 6, observo: 1, rechazo: 1, dePiezas: 4, deSolicitudes: 4, anotadasPorOtro: 1, anotoDeOtros: 0,
    });
    const porWhatsapp = r.body.decisiones.find((d: any) => d.registrado_por_tercero);
    expect(porWhatsapp).toMatchObject({ papel: 'decidio', sobre: 'pieza', etapa: 'Guion', numero: 2, decision: 'aprobado', canal: 'whatsapp', registrado_por: 'Renzo Pruebas Realizador' });
    expect(r.body.decisiones.find((d: any) => d.decision === 'rechazado')).toMatchObject({ sobre: 'solicitud', codigo: informe.solicitudes.volante.codigo });
  });

  it('distingue versiones aprobadas, con cambios y en revisión, y los descartes cuentan como dato', async () => {
    const t = (await resumen('controller', 'realiza')).body.totales;
    expect(t.versiones).toEqual({ enviadas: 4, aprobadas: 2, conCambios: 1, enRevision: 1, pasosRegistrados: 3 });
    expect(t.trabajos).toMatchObject({ participa: 3, descartados: 1, terminados: 1 });
    expect(t.decisiones).toMatchObject({ total: 0, anotoDeOtros: 1 });
  });

  it('fuera del periodo no cuenta nada', async () => {
    const r = await resumen('gerencia', 'disena', `desde=${dia(-40)}&hasta=${dia(-10)}`);
    expect(r.status).toBe(200);
    expect(r.body.totales.trabajos.participa).toBe(0);
    expect(r.body.totales.versiones.enviadas).toBe(0);
    expect(r.body.totales.actividades.realizadas).toBe(0);
    expect(r.body.trabajos).toEqual([]);
  });

  it('sin fechas muestra el mes en curso', async () => {
    const r = await s('gerencia').get(`/reportes/personas/${s('gerencia').personaId}`);
    expect(r.status).toBe(200);
    expect(r.body.desde).toBe(`${dia(0).slice(0, 8)}01`);
    expect(r.body.hasta).toBe(dia(0));
  });

  it('rechaza fechas al revés o periodos de más de un año', async () => {
    expect((await resumen('gerencia', 'disena', `desde=${dia(5)}&hasta=${dia(0)}`)).status).toBe(400);
    expect((await resumen('gerencia', 'disena', `desde=${dia(-500)}&hasta=${dia(0)}`)).status).toBe(400);
    expect((await resumen('gerencia', 'disena', 'desde=2026-02-30')).status).toBe(400);
  });
});

describe('quién puede ver el resumen', () => {
  it('cada persona ve el suyo, pero no el de otra ni el del equipo', async () => {
    const propio = await resumen('practica', 'practica');
    expect(propio.status).toBe(200);
    expect(propio.body.totales.trabajos.participa).toBe(2);
    expect((await resumen('practica', 'disena')).status).toBe(403);
    expect((await s('practica').get(`/reportes/equipo?${PERIODO}`)).status).toBe(403);
    expect((await s('disena').get(`/reportes/equipo?${PERIODO}`)).status).toBe(403);

    const lista = (await s('practica').get('/reportes/personas')).body;
    expect(lista.veAlEquipo).toBe(false);
    expect(lista.personas.map((p: any) => p.id)).toEqual([s('practica').personaId]);
  });

  it('sin sesión no se ve nada', async () => {
    const anonimo = new Agente(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
    expect((await anonimo.get(`/reportes/equipo?${PERIODO}`)).status).toBe(401);
    expect((await anonimo.get(`/reportes/personas/${s('disena').personaId}`)).status).toBe(401);
  });

  it('el trabajo confidencial solo aparece en el resumen de quien participa', async () => {
    const confidencial = informe.trabajos.aniversario.codigo;
    const lider = (await resumen('controller', 'liderav')).body;
    expect(lider.trabajos.map((t: any) => t.codigo)).toContain(confidencial);
    const practicante = (await resumen('practica', 'practica')).body;
    expect(practicante.trabajos.map((t: any) => t.codigo)).not.toContain(confidencial);
  });
});

describe('resumen del equipo', () => {
  it('Gerencia, Coordinación, líder, Controller y TI ven a todos', async () => {
    for (const cuenta of ['gerencia', 'coordina', 'liderav', 'controller', 'admin']) {
      const r = await s(cuenta).get(`/reportes/equipo?${PERIODO}`);
      expect(r.status, cuenta).toBe(200);
      expect(r.body.personas).toHaveLength(CUENTAS.length);
    }
    const lista = (await s('controller').get('/reportes/personas')).body;
    expect(lista.veAlEquipo).toBe(true);
    expect(lista.personas).toHaveLength(CUENTAS.length);
  });

  it('los números de cada fila son los mismos que los del detalle de esa persona', async () => {
    const equipo = (await s('controller').get(`/reportes/equipo?${PERIODO}`)).body;
    expect(equipo.desde).toBe(dia(-2));
    for (const fila of equipo.personas) {
      const detalle = (await s('controller').get(`/reportes/personas/${fila.persona.id}?${PERIODO}`)).body;
      expect(fila.totales, fila.persona.nombre).toEqual(detalle.totales);
    }
    const diana = equipo.personas.find((f: any) => f.persona.nombre === 'Diana Pruebas Diseño');
    expect(diana.totales.versiones.enviadas).toBe(4);
    // Quien no hizo nada igual aparece, en cero
    const admin = equipo.personas.find((f: any) => f.persona.id === s('admin').personaId);
    expect(admin.totales.trabajos.participa).toBe(0);
  });
});
