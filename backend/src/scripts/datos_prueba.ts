/**
 * Datos de prueba: recorre el sistema como lo haría el equipo (por la misma API que usan las pantallas)
 * y deja solicitudes, trabajos, archivos y actividades en distintos estados para poder revisar todo.
 * Solo lo usa el ambiente de pruebas (npm run pruebas): nunca se ejecuta contra la base real.
 */
import sharp from 'sharp';

export interface Cuenta { usuario: string; nombres: string; apellidos: string; areaCodigo: string; roles: string[]; papel: string }

/** Cuentas ficticias del ambiente de pruebas, una por cada papel del sistema. */
export const CUENTAS: Cuenta[] = [
  { usuario: 'p.admin', nombres: 'Alonso', apellidos: 'Pruebas TI', areaCodigo: 'TI', roles: ['admin_ti'], papel: 'Administrador TI: usuarios, catálogos, auditoría' },
  { usuario: 'p.gerencia', nombres: 'Gabriela', apellidos: 'Pruebas Gerencia', areaCodigo: 'GER', roles: ['gerencia'], papel: 'Gerencia: aprueba solicitudes y piezas' },
  { usuario: 'p.coordina', nombres: 'Carla', apellidos: 'Pruebas Coordinación', areaCodigo: 'MKT', roles: ['coordinador'], papel: 'Coordinación de Marketing: atiende la bandeja' },
  { usuario: 'p.liderav', nombres: 'Luis', apellidos: 'Pruebas Líder', areaCodigo: 'MKT_AV', roles: ['lider_av'], papel: 'Líder audiovisual: revisión interna' },
  { usuario: 'p.realiza', nombres: 'Renzo', apellidos: 'Pruebas Realizador', areaCodigo: 'MKT_AV', roles: ['realizador'], papel: 'Realizador audiovisual' },
  { usuario: 'p.disena', nombres: 'Diana', apellidos: 'Pruebas Diseño', areaCodigo: 'MKT_DIS', roles: ['disenador'], papel: 'Diseño gráfico' },
  { usuario: 'p.practica', nombres: 'Paolo', apellidos: 'Pruebas Practicante', areaCodigo: 'MKT_AV', roles: ['practicante'], papel: 'Practicante (no ve lo confidencial)' },
  { usuario: 'p.controller', nombres: 'Cecilia', apellidos: 'Pruebas Controller', areaCodigo: 'CONT', roles: ['controller'], papel: 'Controller: solo lectura' },
];

interface Respuesta { status: number; body: any }

/** Sesión de una persona: guarda su cookie como lo hace el navegador. */
export class Agente {
  private cookies = new Map<string, string>();
  personaId = 0;
  constructor(private base: string, public nombre = 'sin sesión') {}

  async pedir(metodo: string, ruta: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}): Promise<Respuesta> {
    const binario = cuerpo instanceof Uint8Array;
    const r = await fetch(`${this.base}/api${ruta}`, {
      method: metodo,
      headers: {
        ...(cuerpo !== undefined ? { 'Content-Type': binario ? 'application/octet-stream' : 'application/json' } : {}),
        ...(this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        ...cabeceras,
      },
      body: cuerpo === undefined ? undefined : binario ? (cuerpo as Uint8Array) : JSON.stringify(cuerpo),
    });
    for (const c of r.headers.getSetCookie()) {
      const [par] = c.split(';');
      const igual = par.indexOf('=');
      this.cookies.set(par.slice(0, igual), par.slice(igual + 1));
    }
    const texto = await r.text();
    let body: any = {};
    try { body = JSON.parse(texto); } catch { /* respuesta sin JSON */ }
    return { status: r.status, body };
  }
  get = (ruta: string) => this.pedir('GET', ruta);
  post = (ruta: string, cuerpo: unknown = {}) => this.pedir('POST', ruta, cuerpo);
  put = (ruta: string, cuerpo: unknown = {}) => this.pedir('PUT', ruta, cuerpo);
  borrar = (ruta: string) => this.pedir('DELETE', ruta);
}

export interface Paso { texto: string; ok: boolean; detalle?: string }
export interface Informe {
  pasos: Paso[];
  solicitudes: Record<string, { codigo: string; clave: string; titulo: string; esperado: string }>;
  trabajos: Record<string, { codigo: string; titulo: string; esperado: string }>;
  /** Sesiones abiertas de las cuentas de prueba, por si quien llama quiere seguir consultando. */
  sesiones: Record<string, Agente>;
}

class Fallo extends Error {}

/** Exige que la respuesta tenga el código esperado; si no, el paso falla con el mensaje del sistema. */
function exigir(r: Respuesta, esperado: number | number[], que: string) {
  const validos = Array.isArray(esperado) ? esperado : [esperado];
  if (!validos.includes(r.status)) throw new Fallo(`${que}: respondió ${r.status}${r.body?.mensaje ? ` — ${r.body.mensaje}` : ''}`);
  return r.body;
}
function igual(real: unknown, esperado: unknown, que: string) {
  if (real !== esperado) throw new Fallo(`${que}: se esperaba "${esperado}" y quedó "${real}"`);
}

// ---------------------------------------------------------------------
// Archivos de ejemplo (se generan aquí: no se usa material real)
// ---------------------------------------------------------------------
async function cartel(titulo: string, color: string, ancho = 1200, alto = 800, formato: 'png' | 'jpeg' | 'webp' = 'png') {
  const linea = titulo.replace(/[<>&]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">
    <rect width="100%" height="100%" fill="${color}"/>
    <rect x="${ancho * 0.06}" y="${alto * 0.08}" width="${ancho * 0.88}" height="${alto * 0.84}" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="${Math.max(4, ancho / 200)}"/>
    <text x="50%" y="46%" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${Math.round(ancho / 16)}" fill="#ffffff">${linea}</text>
    <text x="50%" y="60%" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${Math.round(ancho / 34)}" fill="#ffffff" fill-opacity=".85">Archivo de prueba · Limablue Marketing</text>
  </svg>`;
  const imagen = sharp(Buffer.from(svg));
  return formato === 'png' ? imagen.png().toBuffer() : formato === 'jpeg' ? imagen.jpeg({ quality: 88 }).toBuffer() : imagen.webp({ quality: 85 }).toBuffer();
}

/** Un PDF mínimo válido de una página con un texto. */
function pdf(texto: string) {
  const contenido = `BT /F1 20 Tf 60 760 Td (${texto.replace(/[()\\]/g, '')}) Tj ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let salida = '%PDF-1.4\n';
  const posiciones: number[] = [];
  objetos.forEach((o, i) => { posiciones.push(salida.length); salida += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const inicioTabla = salida.length;
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posiciones.map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioTabla}\n%%EOF\n`;
  return Buffer.from(salida, 'latin1');
}

// ---------------------------------------------------------------------
// El recorrido
// ---------------------------------------------------------------------
export async function cargarDatosPrueba(
  base: string, contrasena: string, decir: (m: string) => void = console.log, cuentas: Cuenta[] = CUENTAS,
): Promise<Informe> {
  const s: Record<string, Agente> = {};
  const informe: Informe = { pasos: [], solicitudes: {}, trabajos: {}, sesiones: s };
  const paso = async (texto: string, hacer: () => Promise<void>) => {
    try {
      await hacer();
      informe.pasos.push({ texto, ok: true });
      decir(`  ✓ ${texto}`);
    } catch (e) {
      const detalle = e instanceof Fallo ? e.message : `error inesperado: ${(e as Error).message}`;
      informe.pasos.push({ texto, ok: false, detalle });
      decir(`  ✗ ${texto}\n      ${detalle}`);
    }
  };

  // ---- Sesiones ----
  const publico = new Agente(base);
  await paso('Las cuentas de prueba inician sesión', async () => {
    for (const c of cuentas) {
      const a = new Agente(base, `${c.nombres} ${c.apellidos}`);
      exigir(await a.post('/auth/login', { usuario: c.usuario, contrasena }), 200, `ingreso de ${c.usuario}`);
      a.personaId = exigir(await a.get('/auth/yo'), 200, 'datos de la sesión').usuario.persona_id;
      s[c.usuario.slice(2)] = a;
    }
  });
  if (Object.keys(s).length !== cuentas.length) return informe;

  const cat = (await s.coordina.get('/catalogos')).body;
  const opc = (await s.coordina.get('/trabajos/opciones')).body;
  const opcAct = (await s.coordina.get('/actividades/opciones')).body;
  const area = (codigo: string) => cat.areas.find((a: any) => a.codigo === codigo)?.id as number;
  const sede = (nombre: string) => cat.sedes.find((x: any) => x.nombre === nombre)?.id as number;
  const pieza = (grupo: string) => cat.tiposPieza.find((t: any) => t.grupo === grupo)?.id as number;
  const plantilla = (codigo: string) => opc.plantillas.find((p: any) => p.codigo === codigo)?.id as number;
  const canal = (nombre: string) => (opc.canales.find((c: any) => c.nombre === nombre) ?? opc.canales[0]).id as number;
  const tipoActividad = (codigo: string) => opcAct.tipos.find((t: any) => t.codigo === codigo)?.id as number;
  const dia = (mas: number) => new Date(Date.now() + mas * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

  // ---- Ayudas para solicitudes ----
  const pedir = async (clave: string, esperado: string, datos: Record<string, unknown>) => {
    const r = exigir(await publico.post('/publico/solicitudes', datos), 201, 'envío de la solicitud');
    informe.solicitudes[clave] = { codigo: r.codigo, clave: r.clave, titulo: String(datos.titulo), esperado };
    return informe.solicitudes[clave];
  };
  const registrar = async (clave: string, esperado: string, quien: Agente, datos: Record<string, unknown>) => {
    const r = exigir(await quien.post('/tickets', datos), 201, 'registro de la solicitud');
    informe.solicitudes[clave] = { codigo: r.codigo, clave: r.clave, titulo: String(datos.titulo), esperado };
    return informe.solicitudes[clave];
  };
  const accionTicket = async (quien: Agente, codigo: string, accion: string, datos: object, estado?: string) => {
    const r = exigir(await quien.post(`/tickets/${codigo}/acciones/${accion}`, datos), 200, `"${accion}" en ${codigo}`);
    if (estado) igual(r.estado, estado, `estado de ${codigo}`);
  };
  const adjuntarPublico = async (t: { codigo: string; clave: string }, nombre: string, contenido: Buffer) =>
    exigir(await publico.pedir('POST', `/publico/solicitudes/${t.codigo}/adjuntos`, contenido, { 'X-Clave': t.clave, 'X-Nombre': encodeURIComponent(nombre) }), 201, `adjunto "${nombre}"`);

  // ---- Ayudas para archivos ----
  const subir = async (quien: Agente, destino: object, nombre: string, contenido: Buffer) => {
    const inicio = exigir(await quien.post('/archivos/subidas', { nombre, tamano: contenido.length, destino }), 201, `inicio de subida de "${nombre}"`);
    const parte = inicio.tamanoParte ?? contenido.length;
    for (let desde = 0; desde < contenido.length; desde += parte) {
      exigir(await quien.pedir('PUT', `/archivos/subidas/${inicio.uuid}?desde=${desde}`, contenido.subarray(desde, desde + parte)), 200, `envío de "${nombre}"`);
    }
    return exigir(await quien.post(`/archivos/subidas/${inicio.uuid}/terminar`), 200, `cierre de subida de "${nombre}"`);
  };

  // ---- Ayudas para trabajos ----
  const crearTrabajo = async (clave: string, esperado: string, quien: Agente, datos: Record<string, unknown>) => {
    const r = exigir(await quien.post('/trabajos', { responsablePersonaId: quien.personaId, ...datos }), 201, 'creación del trabajo');
    informe.trabajos[clave] = { codigo: r.codigo, titulo: String(datos.titulo), esperado };
    return r.codigo as string;
  };
  const ver = async (quien: Agente, codigo: string) => exigir(await quien.get(`/trabajos/${codigo}`), 200, `ficha de ${codigo}`);
  const etapaActual = (d: any) => d.etapas.find((e: any) => e.id === d.etapa_actual_id);
  const borrador = (d: any) => etapaActual(d).versiones.at(-1);
  const accionTrabajo = async (quien: Agente, codigo: string, accion: string, datos: object = {}, estado?: string) => {
    const r = exigir(await quien.post(`/trabajos/${codigo}/acciones/${accion}`, datos), 200, `"${accion}" en ${codigo}`);
    if (estado) igual(r.estado, estado, `estado de ${codigo}`);
  };
  const decidir = async (quien: Agente, codigo: string, datos: object) => {
    const v = borrador(await ver(quien, codigo));
    return exigir(await quien.post(`/trabajos/${codigo}/versiones/${v.id}/decision`, datos), 200, `decisión en ${codigo}`);
  };
  /** Completa la etapa en curso con lo que se le pase (texto, enlace, archivos o datos de publicación). */
  const completar = async (quien: Agente, codigo: string, con: {
    texto?: string; enlace?: string; notas?: string; archivos?: [string, Buffer][]; publicacion?: object;
  } = {}) => {
    const d = await ver(quien, codigo);
    const e = etapaActual(d);
    if (e.tipo === 'produccion') {
      const v = borrador(d);
      for (const [nombre, contenido] of con.archivos ?? []) await subir(quien, { tipo: 'version', trabajo: codigo, versionId: v.id }, nombre, contenido);
      const cambios = {
        ...(con.texto ? { contenidoTexto: con.texto } : {}), ...(con.enlace ? { enlaceExterno: con.enlace } : {}), ...(con.notas ? { notas: con.notas } : {}),
      };
      if (Object.keys(cambios).length) exigir(await quien.put(`/trabajos/${codigo}/versiones/${v.id}`, cambios), 200, `guardar "${e.nombre}" de ${codigo}`);
    }
    return exigir(await quien.post(`/trabajos/${codigo}/etapas/${e.id}/terminar`, con.publicacion ? { publicacion: con.publicacion } : {}), 200, `terminar "${e.nombre}" de ${codigo}`);
  };
  const estadoSolicitud = async (codigo: string) => (await s.coordina.get(`/tickets/${codigo}`)).body.estado;

  // =====================================================================
  decir('\nSolicitudes de otras áreas');
  // =====================================================================
  await paso('1. Afiche para Recepción: de la solicitud con imagen de referencia hasta la conformidad del solicitante', async () => {
    const t = await pedir('afiche', 'cerrado', {
      solicitanteNombre: 'Marisol Quispe', areaId: area('REC'), sedeId: sede('Lince'), contacto: 'anexo 214',
      titulo: 'Afiche de horario de atención para la sede Lince', tipoPiezaId: pieza('impreso'), fechaDeseada: dia(10),
      descripcion: 'Necesitamos un afiche A3 con el nuevo horario de atención (lunes a sábado, 8:00 a 20:00) para pegar en la entrada y en caja.',
    });
    await adjuntarPublico(t, 'Afiche actual en la entrada.jpg', await cartel('Horario actual', '#7a8b99', 900, 1200, 'jpeg'));
    await accionTicket(s.coordina, t.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: s.disena.personaId, motivo: 'Va para esta semana.' }, 'aprobado');
    const w = await crearTrabajo('afiche', 'entregado', s.disena, {
      plantillaId: plantilla('DIS_IMPRESO'), ticketCodigo: t.codigo, titulo: 'Afiche de horario sede Lince', tipoPiezaId: pieza('impreso'),
      datos: { medidas: 'A3', cantidad: '4', material: 'Couché 150 g' }, fechaCompromiso: dia(6),
    });
    igual(await estadoSolicitud(t.codigo), 'en_produccion', 'la solicitud pasa a producción al abrir el trabajo');
    await accionTrabajo(s.disena, w, 'iniciar', {}, 'en_curso');
    const r = await completar(s.disena, w, {
      archivos: [['Afiche horario Lince.png', await cartel('Horario de atención', '#1f7a8c', 1240, 1754)], ['Afiche horario Lince.pdf', pdf('Afiche de horario - sede Lince - version para imprenta')]],
      notas: 'Versión para imprenta en PDF y vista previa en PNG.',
    });
    igual(r.enRevision, true, 'el diseño queda esperando la validación del solicitante');
    // Diseño registra la conformidad que la solicitante dio de palabra
    await decidir(s.disena, w, { decision: 'aprobado', canal: 'verbal', comentario: 'Marisol lo vio en pantalla y dio el visto bueno.' });
    await completar(s.disena, w); // Impresión
    const fin = await completar(s.disena, w, { publicacion: { tipo: 'instalado', canalId: canal('Material impreso'), fecha: dia(0), cantidad: 4, sedeId: sede('Lince'), notas: 'Dos en la entrada y dos en caja.' } });
    igual(fin.estado, 'entregado', 'estado del trabajo');
    igual(await estadoSolicitud(t.codigo), 'por_validar', 'al cerrarse el trabajo la solicitud espera la conformidad');
    exigir(await publico.post(`/publico/solicitudes/${t.codigo}/validacion`, { clave: t.clave, resultado: 'conforme', comentario: 'Quedó muy bien, gracias.' }), 200, 'conformidad desde el enlace personal');
    igual(await estadoSolicitud(t.codigo), 'cerrado', 'estado final de la solicitud');
  });

  await paso('2. Reel para Ingeniería ortopédica: guion observado, aprobación por WhatsApp con captura y edición esperando a Gerencia', async () => {
    const t = await pedir('reel', 'en_produccion', {
      solicitanteNombre: 'Jorge Salcedo', areaId: area('IO'), contacto: 'jsalcedo@ejemplo.pe', titulo: 'Reel sobre plantillas ortopédicas a medida',
      descripcion: 'Un reel corto que explique cómo se fabrican las plantillas a medida, para Instagram y TikTok.', tipoPiezaId: pieza('video'), prioridad: 'alta',
    });
    await accionTicket(s.gerencia, t.codigo, 'aprobar', { areaDestinoId: area('MKT_AV'), asignadoPersonaId: s.realiza.personaId }, 'aprobado');
    const w = await crearTrabajo('reel', 'en_revision', s.realiza, {
      plantillaId: plantilla('AV_PIEZA'), ticketCodigo: t.codigo, titulo: 'Reel de plantillas ortopédicas a medida', tipoPiezaId: pieza('video'),
      descripcion: 'Reel vertical de 30 segundos para redes.', datos: { duracion: '30 segundos', formato: 'Vertical 9:16' },
      implicados: [s.practica.personaId], prioridad: 'alta', fechaCompromiso: dia(8),
    });
    await accionTrabajo(s.realiza, w, 'iniciar', {}, 'en_curso');
    await completar(s.realiza, w, { texto: 'ESCENA 1. Taller: el técnico toma el molde del pie.\nESCENA 2. Fabricación de la plantilla.\nESCENA 3. Paciente caminando con sus plantillas nuevas.' });
    const obs = await decidir(s.gerencia, w, { decision: 'observado', comentario: 'Falta el cierre con el logo y el número de citas.' });
    igual(obs.estado, 'por_corregir', 'el guion observado vuelve a corrección');
    await completar(s.realiza, w, { texto: 'ESCENA 1. Taller: el técnico toma el molde del pie.\nESCENA 2. Fabricación de la plantilla.\nESCENA 3. Paciente caminando con sus plantillas nuevas.\nCIERRE. Logo de Limablue y número para citas.' });
    // Gerencia aprobó por WhatsApp: el realizador lo registra con la captura como evidencia
    const v2 = borrador(await ver(s.realiza, w));
    const captura = await subir(s.realiza, { tipo: 'evidencia', trabajo: w, versionId: v2.id }, 'Captura WhatsApp Gerencia.png', await cartel('"Aprobado, sigan"', '#128c7e', 720, 1280));
    await decidir(s.realiza, w, { decision: 'aprobado', canal: 'whatsapp', enNombreDePersonaId: s.gerencia.personaId, evidenciaUuid: captura.uuid });
    await completar(s.realiza, w, { texto: 'Locación: taller de Surquillo. Equipo: cámara, luces, micrófono de solapa. Fecha tentativa: jueves por la mañana.' });
    await completar(s.practica, w); // Grabación (la avanza el practicante del equipo)
    await completar(s.realiza, w); // Material
    const ed = await completar(s.realiza, w, {
      archivos: [['Portada del reel.jpg', await cartel('Plantillas a medida', '#e07a5f', 1080, 1920, 'jpeg')]],
      enlace: 'https://frame.io/reel/plantillas-v1', notas: 'Primera versión con música y subtítulos.',
    });
    igual(ed.enRevision, true, 'la edición pasa a revisión');
    const n1 = await decidir(s.liderav, w, { decision: 'aprobado', comentario: 'Buen ritmo. Pasa a Gerencia.' });
    igual(n1.siguienteNivel, 'Aprobación Gerencia', 'tras la revisión interna sigue Gerencia');
    exigir(await s.practica.post(`/trabajos/${w}/comentarios`, { cuerpo: '@p.coordina ¿la música tiene licencia para TikTok?' }), 201, 'comentario con mención');
    exigir(await s.coordina.post(`/trabajos/${w}/comentarios`, { cuerpo: 'Sí, es de la biblioteca con licencia comercial.' }), 201, 'respuesta al comentario');
  });

  await paso('3. Banner urgente para Contact Center: se pide información, el solicitante responde con texto e imagen y el diseño queda por corregir', async () => {
    const t = await pedir('banner', 'en_produccion', {
      solicitanteNombre: 'Lucía Paredes', areaId: area('CC'), titulo: 'Banner web para la campaña escolar', tipoPiezaId: pieza('digital'),
      descripcion: 'Banner para la página web anunciando la campaña escolar de evaluación de la pisada.', prioridad: 'urgente',
      motivoUrgencia: 'La campaña empieza el lunes y la web debe estar lista el viernes.', fechaDeseada: dia(3),
    });
    await accionTicket(s.coordina, t.codigo, 'pedir_info', { motivo: '¿Qué medidas necesita la web y qué texto debe ir? Si tiene el logo de la campaña, adjúntelo.' }, 'requiere_info');
    await adjuntarPublico(t, 'Logo campaña escolar.png', await cartel('Campaña escolar', '#f2a65a', 800, 800));
    const resp = exigir(await publico.post(`/publico/solicitudes/${t.codigo}/respuesta`, { clave: t.clave, respuesta: 'Medidas 1920 x 600 px. Texto: "Evaluación de la pisada gratis para escolares". Adjunto el logo.' }), 200, 'respuesta del solicitante');
    igual(resp.estado, 'por_aprobar', 'al responder vuelve a la bandeja');
    await accionTicket(s.coordina, t.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: s.disena.personaId }, 'aprobado');
    const w = await crearTrabajo('banner', 'por_corregir', s.disena, {
      plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: t.codigo, titulo: 'Banner web campaña escolar', tipoPiezaId: pieza('digital'),
      datos: { formato: 'Horizontal 16:9', destino: 'Página web' }, prioridad: 'urgente', fechaCompromiso: dia(2),
    });
    await accionTrabajo(s.disena, w, 'iniciar');
    await completar(s.disena, w, { archivos: [['Banner campaña escolar.png', await cartel('Campaña escolar', '#3d5a80', 1920, 600)]] });
    const obs = await decidir(s.coordina, w, { decision: 'observado', comentario: 'El texto principal se pierde: subir el contraste y agrandar la frase.' });
    igual(obs.estado, 'por_corregir', 'el diseño observado vuelve a corrección');
  });

  await paso('4. Volante para Tesorería: Gerencia lo rechaza y el solicitante ve el motivo', async () => {
    const t = await pedir('volante', 'rechazado', {
      solicitanteNombre: 'Pedro Huamán', areaId: area('TES'), titulo: 'Volante de descuento para pacientes nuevos',
      descripcion: 'Volante con 20% de descuento en la primera consulta para repartir en la calle.',
    });
    await accionTicket(s.gerencia, t.codigo, 'rechazar', { motivo: 'Este mes no hay campaña de descuentos aprobada. Volver a pedirlo en enero con el visto bueno de Gerencia.' }, 'rechazado');
    const c = (await publico.get(`/publico/solicitudes/${t.codigo}`)).body;
    if (!String(c.motivoCierre ?? '').includes('no hay campaña')) throw new Fallo('el solicitante no ve el motivo del rechazo en la consulta');
  });

  await paso('5. Solicitud repetida de Recepción: se marca como duplicada de la primera', async () => {
    const t = await pedir('repetida', 'duplicado', {
      solicitanteNombre: 'Marisol Quispe', areaId: area('REC'), sedeId: sede('Lince'), titulo: 'Afiche con horarios de Lince (otra vez)',
      descripcion: 'Envío de nuevo el pedido del afiche de horarios por si no llegó el anterior.',
    });
    await accionTicket(s.coordina, t.codigo, 'duplicado', { codigoOriginal: informe.solicitudes.afiche.codigo }, 'duplicado');
  });

  await paso('6. Pedido verbal y confidencial de Gerencia: trabajo audiovisual en pausa', async () => {
    const t = await registrar('aniversario', 'en_produccion', s.coordina, {
      origen: 'verbal', solicitanteNombre: 'Gerencia General', areaId: area('GER'), titulo: 'Video sorpresa por el aniversario de la empresa',
      descripcion: 'Video con saludos del equipo para proyectar en la celebración. Es sorpresa: no comentarlo.', confidencial: true, areaDestinoId: area('MKT_AV'), tipoPiezaId: pieza('video'),
    });
    await accionTicket(s.gerencia, t.codigo, 'aprobar', { areaDestinoId: area('MKT_AV'), asignadoPersonaId: s.liderav.personaId }, 'aprobado');
    const w = await crearTrabajo('aniversario', 'en_pausa', s.liderav, {
      plantillaId: plantilla('AV_PIEZA'), ticketCodigo: t.codigo, titulo: 'Video sorpresa de aniversario', tipoPiezaId: pieza('video'), confidencial: true,
    });
    await accionTrabajo(s.liderav, w, 'iniciar');
    await accionTrabajo(s.liderav, w, 'pausar', { motivo: 'A la espera de la fecha de la celebración.' }, 'en_pausa');
    igual((await s.practica.get(`/trabajos/${w}`)).status, 404, 'el practicante no debe ver el trabajo confidencial');
    igual((await s.practica.get(`/tickets/${t.codigo}`)).status, 404, 'el practicante no debe ver la solicitud confidencial');
  });

  await paso('7. Tarjetas para Compras: queda sin tocar en la bandeja (por aprobar)', async () => {
    await pedir('tarjetas', 'por_aprobar', {
      solicitanteNombre: 'Silvia Rojas', areaId: area('COMP'), titulo: 'Tarjetas de presentación para el área de Compras',
      descripcion: 'Tarjetas para tres personas del área, con el diseño institucional vigente.', tipoPiezaId: pieza('impreso'), fechaDeseada: dia(15),
    });
  });

  await paso('8. Señalética para Recepción: queda esperando la respuesta del solicitante (falta información)', async () => {
    const t = await pedir('senaletica', 'requiere_info', {
      solicitanteNombre: 'Karina Soto', areaId: area('REC'), sedeId: sede('San Miguel'), titulo: 'Señalética para la sala de rayos X',
      descripcion: 'Letrero para la puerta de la sala de rayos X y flechas para el pasillo.',
    });
    await accionTicket(s.coordina, t.codigo, 'pedir_info', { motivo: '¿Cuántas flechas necesita y de qué tamaño es la puerta? Una foto del pasillo ayudaría.' }, 'requiere_info');
  });

  await paso('9. Fotos para Recursos Humanos: se descarta el trabajo y se cancela la solicitud con su motivo', async () => {
    const t = await pedir('fotos', 'cancelado', {
      solicitanteNombre: 'Ana Belén Torres', areaId: area('RRHH'), titulo: 'Fotos del equipo para la página de Recursos Humanos',
      descripcion: 'Sesión de fotos de los equipos de cada sede para la sección "Trabaja con nosotros".',
    });
    await accionTicket(s.coordina, t.codigo, 'aprobar', { areaDestinoId: area('MKT_AV'), asignadoPersonaId: s.realiza.personaId }, 'aprobado');
    const w = await crearTrabajo('fotos', 'descartado', s.realiza, { plantillaId: plantilla('AV_PIEZA'), ticketCodigo: t.codigo, titulo: 'Sesión de fotos de equipos por sede' });
    await accionTrabajo(s.realiza, w, 'iniciar');
    // Con el trabajo abierto no se puede cancelar: primero hay que descartarlo
    igual((await s.coordina.post(`/tickets/${t.codigo}/acciones/cancelar`, { motivo: 'Intento con trabajo abierto' })).status, 409, 'cancelar con un trabajo abierto debe rechazarse');
    await accionTrabajo(s.liderav, w, 'descartar', { motivo: 'Recursos Humanos pospuso la sección de la web.' }, 'descartado');
    await accionTicket(s.coordina, t.codigo, 'cancelar', { motivo: 'El área pidió dejarlo sin efecto hasta el próximo año.' }, 'cancelado');
  });

  await paso('10. Brochure para Innovación: se entrega, el solicitante responde "no conforme" y vuelve a producción', async () => {
    const t = await pedir('brochure', 'en_produccion', {
      solicitanteNombre: 'Diego Alarcón', areaId: area('INN'), titulo: 'Brochure digital del servicio de análisis de la marcha',
      descripcion: 'Brochure en PDF de dos páginas para enviar por correo a clínicas aliadas.', tipoPiezaId: pieza('digital'),
    });
    await accionTicket(s.coordina, t.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: s.disena.personaId }, 'aprobado');
    const w = await crearTrabajo('brochure', 'publicado', s.disena, {
      plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: t.codigo, titulo: 'Brochure análisis de la marcha', tipoPiezaId: pieza('digital'), datos: { destino: 'Correo a clínicas aliadas' },
    });
    await accionTrabajo(s.disena, w, 'iniciar');
    await completar(s.disena, w, { archivos: [['Brochure análisis de la marcha.pdf', pdf('Brochure - Analisis de la marcha - Limablue')], ['Portada brochure.webp', await cartel('Análisis de la marcha', '#5f0f40', 1200, 1600, 'webp')]] });
    await decidir(s.disena, w, { decision: 'aprobado', canal: 'correo', comentario: 'Diego respondió el correo con su aprobación.' });
    const fin = await completar(s.disena, w, { publicacion: { tipo: 'publicado', canalId: canal('Uso interno de áreas'), fecha: dia(0), notas: 'Enviado por correo al área.' } });
    igual(fin.estado, 'publicado', 'estado del trabajo');
    igual(await estadoSolicitud(t.codigo), 'por_validar', 'la solicitud espera la conformidad');
    const v = exigir(await publico.post(`/publico/solicitudes/${t.codigo}/validacion`, { clave: t.clave, resultado: 'no_conforme', comentario: 'Falta la página con los precios y el teléfono está desactualizado.' }), 200, 'respuesta "no conforme"');
    igual(v.estado, 'en_produccion', 'con "no conforme" vuelve a producción');
  });

  await paso('11. Pedido interno de Diseño a Audiovisual: aprobado y todavía sin trabajo', async () => {
    const t = await registrar('interno', 'aprobado', s.coordina, {
      origen: 'interno_marketing', solicitanteNombre: 'Diana (Diseño gráfico)', areaId: area('MKT_DIS'), areaDestinoId: area('MKT_AV'),
      titulo: 'Fotos de producto para el catálogo de plantillas', descripcion: 'Diseño necesita fotos con fondo blanco de los seis modelos de plantillas para el catálogo.',
    });
    await accionTicket(s.gerencia, t.codigo, 'aprobar', { areaDestinoId: area('MKT_AV') }, 'aprobado');
  });

  await paso('12. Banner para pantallas de ONE: publicado y esperando la conformidad (para probar el enlace personal)', async () => {
    const t = await registrar('pantalla', 'por_validar', s.coordina, {
      origen: 'verbal', solicitanteNombre: 'Rocío Medina', areaId: area('REC'), sedeId: sede('ONE'), contacto: 'anexo 301',
      titulo: 'Banner para la pantalla de recepción de ONE', descripcion: 'Imagen para la pantalla de la sala de espera con el horario de fin de año.', tipoPiezaId: pieza('digital'),
    });
    await accionTicket(s.coordina, t.codigo, 'aprobar', { areaDestinoId: area('MKT_DIS'), asignadoPersonaId: s.disena.personaId }, 'aprobado');
    const w = await crearTrabajo('pantalla', 'publicado', s.disena, {
      plantillaId: plantilla('DIS_DIGITAL'), ticketCodigo: t.codigo, titulo: 'Banner pantalla recepción ONE', tipoPiezaId: pieza('digital'), datos: { formato: 'Horizontal 16:9', destino: 'Pantallas en sede' },
    });
    await accionTrabajo(s.disena, w, 'iniciar');
    await completar(s.disena, w, { archivos: [['Banner pantalla ONE.png', await cartel('Horario de fin de año', '#264653', 1920, 1080)]] });
    await decidir(s.coordina, w, { decision: 'aprobado', comentario: 'Aprobado por Coordinación en lugar de la solicitante.' });
    await completar(s.disena, w, { publicacion: { tipo: 'publicado', canalId: canal('Pantallas en sede'), fecha: dia(0), sedeId: sede('ONE') } });
    igual(await estadoSolicitud(t.codigo), 'por_validar', 'estado de la solicitud');
  });

  // =====================================================================
  decir('\nTrabajos propios de Marketing (sin solicitud)');
  // =====================================================================
  await paso('13. Reel propio de Audiovisual: flujo completo hasta publicarse en TikTok', async () => {
    const w = await crearTrabajo('tiktok', 'publicado', s.liderav, {
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Reel: 5 señales de que necesitas plantillas', tipoPiezaId: pieza('video'),
      datos: { duracion: '45 segundos', formato: 'Vertical 9:16' }, implicados: [s.realiza.personaId], usaIa: true,
    });
    await accionTrabajo(s.liderav, w, 'iniciar');
    await completar(s.liderav, w, { texto: 'GANCHO. "¿Te duelen los pies al final del día?"\nLISTA. Cinco señales con texto en pantalla.\nCIERRE. "Agenda tu evaluación".' });
    await decidir(s.gerencia, w, { decision: 'aprobado', comentario: 'Aprobado. Que el gancho dure menos de 3 segundos.' });
    await completar(s.liderav, w, { texto: 'Se graba en la sede Paz Soldán con una fisioterapeuta como presentadora.' });
    await completar(s.realiza, w); // Grabación
    await completar(s.realiza, w); // Material
    await completar(s.liderav, w, { archivos: [['Miniatura 5 señales.jpg', await cartel('5 señales', '#2a9d8f', 1080, 1920, 'jpeg')]], enlace: 'https://frame.io/reel/5-senales-final' });
    await decidir(s.liderav, w, { decision: 'aprobado' }); // Revisión interna: el líder puede aprobar su propio trabajo
    await decidir(s.gerencia, w, { decision: 'aprobado', comentario: 'Listo para publicar.' });
    const fin = await completar(s.liderav, w, { publicacion: { tipo: 'publicado', canalId: canal('TikTok'), fecha: dia(0), enlace: 'https://www.tiktok.com/@limablue/video/7300000000000000001' } });
    igual(fin.estado, 'publicado', 'estado del trabajo');
  });

  await paso('14. Post de Diseño todavía sin empezar, con fecha de compromiso', async () => {
    await crearTrabajo('post', 'pendiente', s.disena, {
      plantillaId: plantilla('DIS_DIGITAL'), titulo: 'Post por el Día del Fisioterapeuta', tipoPiezaId: pieza('digital'),
      datos: { formato: 'Cuadrado 1:1', destino: 'Instagram y Facebook' }, fechaCompromiso: dia(4),
    });
  });

  await paso('15. Historia del practicante: guion en borrador, un archivo quitado (papelera) y aviso de archivo repetido', async () => {
    const w = await crearTrabajo('historia', 'en_curso', s.practica, {
      plantillaId: plantilla('AV_PIEZA'), titulo: 'Historia de Instagram: tips de postura en la oficina', tipoPiezaId: pieza('video'), implicados: [s.liderav.personaId],
    });
    await accionTrabajo(s.practica, w, 'iniciar');
    const v = borrador(await ver(s.practica, w));
    exigir(await s.practica.put(`/trabajos/${w}/versiones/${v.id}`, { contenidoTexto: 'TIP 1. Pantalla a la altura de los ojos.\nTIP 2. Pies apoyados en el piso.\n(Falta el tip 3)' }), 200, 'guardar el guion en borrador');
    // Mismo banner que ya está en otro trabajo: el sistema avisa que el archivo está repetido
    const w2 = await crearTrabajo('volanteDescartado', 'en_curso', s.disena, { plantillaId: plantilla('DIS_DIGITAL'), titulo: 'Volante digital de la campaña escolar', tipoPiezaId: pieza('digital') });
    await accionTrabajo(s.disena, w2, 'iniciar');
    const v2 = borrador(await ver(s.disena, w2));
    const destino = { tipo: 'version', trabajo: w2, versionId: v2.id };
    const repetido = await subir(s.disena, destino, 'Banner campaña escolar (copia).png', await cartel('Campaña escolar', '#3d5a80', 1920, 600));
    if (!repetido.duplicadoDe) throw new Fallo('no avisó que el archivo ya estaba en otro trabajo');
    const sobra = await subir(s.disena, destino, 'Prueba de color descartada.png', await cartel('Prueba de color', '#9d4edd', 800, 800));
    exigir(await s.disena.borrar(`/archivos/${sobra.uuid}`), 200, 'quitar un archivo del borrador');
    const quedan = (await ver(s.disena, w2)).etapas[0].versiones.at(-1).archivos?.length;
    if (quedan !== undefined) igual(quedan, 1, 'archivos que quedan en el borrador');
  });

  // =====================================================================
  decir('\nActividades, delegaciones y permisos');
  // =====================================================================
  await paso('16. Actividades: grabación con horas, reunión, gestión con imprenta, plan de la semana y una cancelada', async () => {
    const reel = informe.trabajos.reel?.codigo ?? null;
    const afiche = informe.trabajos.afiche?.codigo ?? null;
    exigir(await s.realiza.post('/actividades', {
      tipoActividadId: tipoActividad('GRABACION'), titulo: 'Grabación en el taller para el reel de plantillas', fecha: dia(-1), estado: 'realizada',
      horaInicio: '09:00', horaFin: '12:30', lugarTexto: 'Taller de Surquillo', guardarLugar: true, participantes: [s.practica.personaId],
      otrasPersonas: 'Técnico ortopédico (aparece en cámara)', trabajoCodigo: reel,
    }), 201, 'grabación realizada');
    exigir(await s.coordina.post('/actividades', {
      tipoActividadId: tipoActividad('REUNION'), titulo: 'Reunión semanal de Marketing', fecha: dia(0), estado: 'realizada', horaInicio: '08:30', horaFin: '09:15',
      participantes: [s.liderav.personaId, s.realiza.personaId, s.disena.personaId, s.practica.personaId],
    }), 201, 'reunión realizada');
    exigir(await s.disena.post('/actividades', {
      tipoActividadId: tipoActividad('GESTION_PROV'), titulo: 'Coordinación con la imprenta por los afiches', fecha: dia(0), estado: 'realizada', duracionMin: 40, trabajoCodigo: afiche,
    }), 201, 'gestión con proveedor');
    exigir(await s.coordina.post('/actividades', {
      tipoActividadId: tipoActividad('GRABACION'), titulo: 'Grabación de testimonios en San Miguel', fecha: dia(2), estado: 'programada', horaInicio: '15:00', horaFin: '17:00',
      sedeId: sede('San Miguel'), responsablePersonaId: s.realiza.personaId, participantes: [s.practica.personaId],
    }), 201, 'grabación programada');
    const evento = exigir(await s.coordina.post('/actividades', {
      tipoActividadId: tipoActividad('EVENTO'), titulo: 'Feria de salud en el colegio San Agustín', fecha: dia(5), estado: 'programada', horaInicio: '10:00', horaFin: '13:00',
      lugarTexto: 'Colegio San Agustín', responsablePersonaId: s.liderav.personaId, participantes: [s.realiza.personaId, s.disena.personaId],
    }), 201, 'evento programado');
    const cancelar = exigir(await s.coordina.post('/actividades', {
      tipoActividadId: tipoActividad('GRABACION'), titulo: 'Grabación con el doctor invitado', fecha: dia(3), estado: 'programada', horaInicio: '11:00', horaFin: '12:00',
      sedeId: sede('Paz Soldán'), responsablePersonaId: s.realiza.personaId,
    }), 201, 'grabación por cancelar');
    const cancelada = exigir(await s.coordina.put(`/actividades/${cancelar.id}`, {
      tipoActividadId: tipoActividad('GRABACION'), titulo: 'Grabación con el doctor invitado', fecha: dia(3), estado: 'cancelada', horaInicio: '11:00', horaFin: '12:00',
      sedeId: sede('Paz Soldán'), responsablePersonaId: s.realiza.personaId, motivoCancelacion: 'El doctor reprogramó su agenda.',
    }), 200, 'cancelar la grabación');
    igual(cancelada.estado, 'cancelada', 'estado de la actividad cancelada');
    if (!evento.id) throw new Fallo('el evento programado no devolvió su identificador');
  });

  await paso('17. Delegación: Gerencia delega sus aprobaciones al líder audiovisual por una semana', async () => {
    exigir(await s.gerencia.post('/delegaciones', {
      titularId: s.gerencia.personaId, delegadoId: s.liderav.personaId, alcance: 'todo', hasta: dia(7), motivo: 'Viaje de Gerencia la próxima semana.',
    }), 201, 'crear la delegación');
  });

  await paso('18. Permisos: quien solo lee no crea ni decide, y sin sesión no se abre ningún archivo', async () => {
    igual((await s.controller.post('/trabajos', { plantillaId: plantilla('AV_PIEZA'), titulo: 'Intento del controller', responsablePersonaId: s.realiza.personaId })).status, 403, 'el controller no debe crear trabajos');
    igual((await s.controller.post('/actividades', { tipoActividadId: tipoActividad('REUNION'), titulo: 'Intento', fecha: dia(0), estado: 'realizada', duracionMin: 10 })).status, 403, 'el controller no debe registrar actividades');
    igual((await s.practica.post(`/tickets/${informe.solicitudes.tarjetas.codigo}/acciones/aprobar`, { areaDestinoId: area('MKT_DIS') })).status, 403, 'el practicante no debe aprobar solicitudes');
    const ficha = (await s.coordina.get(`/tickets/${informe.solicitudes.afiche.codigo}`)).body;
    const uuid = ficha.archivos?.[0]?.uuid;
    if (!uuid) throw new Fallo('la solicitud del afiche no muestra su imagen de referencia');
    igual((await publico.get(`/archivos/${uuid}`)).status, 401, 'sin sesión no debe abrirse un archivo');
    igual((await s.coordina.get(`/archivos/${uuid}`)).status, 200, 'con sesión el archivo debe abrirse');
  });

  // =====================================================================
  decir('\nComprobación final: lo que quedó guardado');
  // =====================================================================
  await paso('Cada solicitud quedó en el estado esperado', async () => {
    const mal: string[] = [];
    for (const t of Object.values(informe.solicitudes)) {
      const estado = await estadoSolicitud(t.codigo);
      if (estado !== t.esperado) mal.push(`${t.codigo} quedó "${estado}" y se esperaba "${t.esperado}"`);
    }
    if (mal.length) throw new Fallo(mal.join('; '));
  });
  await paso('Cada trabajo quedó en el estado esperado', async () => {
    const mal: string[] = [];
    for (const w of Object.values(informe.trabajos)) {
      const estado = (await s.gerencia.get(`/trabajos/${w.codigo}`)).body.estado;
      if (estado !== w.esperado) mal.push(`${w.codigo} quedó "${estado}" y se esperaba "${w.esperado}"`);
    }
    if (mal.length) throw new Fallo(mal.join('; '));
  });
  await paso('Las bandejas muestran lo pendiente: Gerencia tiene piezas por decidir y el historial quedó escrito', async () => {
    const pendientes = (await s.gerencia.get('/trabajos/pendientes')).body.pendientes ?? [];
    if (!pendientes.some((p: any) => p.codigo === informe.trabajos.reel?.codigo)) throw new Fallo('Gerencia no ve el reel entre sus pendientes');
    const ficha = (await s.coordina.get(`/tickets/${informe.solicitudes.banner.codigo}`)).body;
    if (!ficha.historial?.some((h: any) => String(h.motivo ?? '').startsWith('Respuesta del solicitante'))) throw new Fallo('la respuesta del solicitante no quedó en el historial');
    if ((ficha.archivos ?? []).length !== 1) throw new Fallo('el logo que adjuntó el solicitante no aparece en la solicitud');
  });
  return informe;
}
