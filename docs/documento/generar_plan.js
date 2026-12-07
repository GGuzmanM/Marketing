const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, HeadingLevel, LevelFormat, BorderStyle, Header, Footer, PageNumber,
  TableOfContents, PageBreak, VerticalAlign, TabStopType, ImageRun,
} = require('docx');

const SALIDA = process.argv[2];
const FIG = process.argv[3];
const AZUL = '1F4E79', AZUL_CLARO = 'DCE6F1', GRIS = '595959', GRIS_BORDE = 'A6A6A6';
const FUENTE = 'Calibri';
const ANCHO = 9638;

function runs(texto, base = {}) {
  return texto.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(t =>
    t.startsWith('**') ? new TextRun({ ...base, text: t.slice(2, -2), bold: true }) : new TextRun({ ...base, text: t }));
}
const p = (texto, opt = {}) => new Paragraph({ children: runs(texto, opt.run), spacing: { after: 120, line: 276 }, alignment: opt.align ?? AlignmentType.JUSTIFIED, ...opt.par });
const h1 = (t, nueva = false) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: nueva, children: [new TextRun(t)] });
const h2 = (t, nueva = false) => new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: nueva, children: [new TextRun(t)] });
const h3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const vinieta = (t, nivel = 0) => new Paragraph({ numbering: { reference: 'vinietas', level: nivel }, children: runs(t), spacing: { after: 60, line: 276 } });
const numerada = (t, ref) => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 60, line: 276 } });
const titulo = t => new Paragraph({ spacing: { before: 0, after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: AZUL_CLARO, space: 4 } }, children: [new TextRun({ text: t, bold: true, size: 30, color: AZUL, font: FUENTE })] });
const salto = () => new Paragraph({ children: [new PageBreak()] });
const espacio = (n = 120) => new Paragraph({ spacing: { after: n }, children: [] });
const nota = t => new Paragraph({ spacing: { before: 60, after: 160 }, children: runs(t, { size: 18, italics: true, color: GRIS }) });

// Bloque de texto monoespaciado (estructura de carpetas)
function arbol(lineas, pad = 36) {
  return new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: [ANCHO],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: ANCHO, type: WidthType.DXA },
      borders: { top: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' },
                 left: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' } },
      shading: { fill: 'F7F7F7', type: ShadingType.CLEAR, color: 'auto' },
      margins: { top: 120, bottom: 120, left: 200, right: 120 },
      children: lineas.map(([ruta, desc]) => new Paragraph({ spacing: { after: 0, line: 240 }, children: [
        new TextRun({ text: ruta.padEnd(pad, ' '), font: 'Consolas', size: 17, color: '262626' }),
        ...(desc ? [new TextRun({ text: desc, font: FUENTE, size: 18, color: GRIS })] : []),
      ] })),
    })] })],
  });
}

const borde = { style: BorderStyle.SINGLE, size: 4, color: GRIS_BORDE };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };
function tabla(encabezados, filas, anchos) {
  const total = anchos.reduce((a, b) => a + b, 0);
  const celda = (texto, ancho, esEnc, fila) => new TableCell({
    width: { size: ancho, type: WidthType.DXA },
    borders: bordes,
    verticalAlign: VerticalAlign.CENTER,
    shading: esEnc ? { fill: AZUL, type: ShadingType.CLEAR, color: 'auto' }
                   : (fila % 2 === 1 ? { fill: 'F2F6FA', type: ShadingType.CLEAR, color: 'auto' } : undefined),
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(texto).split('\n').map(linea => new Paragraph({
      spacing: { after: 0, line: 252 },
      children: runs(linea, esEnc ? { bold: true, color: 'FFFFFF', size: 19 } : { size: 19 }),
    })),
  });
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: anchos,
    rows: [
      new TableRow({ tableHeader: true, children: encabezados.map((e, i) => celda(e, anchos[i], true)) }),
      ...filas.map((f, n) => new TableRow({ cantSplit: true, children: f.map((c, i) => celda(c, anchos[i], false, n)) })),
    ],
  });
}

// Figuras: misma escala para todas (686 px de diagrama = 600 px en la página)
let nFig = 0;
function figura(archivo, leyenda) {
  const buf = fs.readFileSync(path.join(FIG, archivo));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);   // PNG a escala 3
  let ancho = Math.round((w / 3) * 600 / 686), alto = Math.round(ancho * h / w);
  if (alto > 680) { ancho = Math.round(ancho * 680 / alto); alto = 680; }
  nFig++;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new ImageRun({ type: 'png', data: buf, transformation: { width: ancho, height: alto },
        altText: { title: leyenda, description: leyenda, name: archivo } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: `Figura ${nFig}. `, bold: true, size: 18, color: GRIS }), new TextRun({ text: leyenda, size: 18, color: GRIS })] }),
  ];
}

const c = [];

// ---------------- Portada ----------------
c.push(
  espacio(1800),
  new Paragraph({ children: [new TextRun({ text: 'LIMABLUE', bold: true, size: 28, color: AZUL, characterSpacing: 60 })] }),
  new Paragraph({ spacing: { after: 600 }, children: [new TextRun({ text: 'Área de Tecnologías de la Información', size: 22, color: GRIS })] }),
  new Paragraph({ children: [new TextRun({ text: 'Sistema de Gestión de Marketing', bold: true, size: 52, color: AZUL })] }),
  new Paragraph({ spacing: { after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: AZUL, space: 8 } },
    children: [new TextRun({ text: 'Plan de desarrollo, flujos y requerimientos', size: 32, color: '404040' })] }),
  espacio(1400),
  tabla(['Dato', 'Detalle'], [
    ['Documento', 'Plan y requerimientos del nuevo sistema de Marketing'],
    ['Fecha', '30 de noviembre de 2026'],
    ['Elaborado por', 'Área de TI'],
    ['Dirigido a', 'Controller · Gerencia General · Gerente de Innovación · Equipo de Marketing'],
    ['Clasificación', 'Uso interno'],
  ], [2400, 7238]),
  salto(),
);

// ---------------- Control ----------------
c.push(
  titulo('Contenido'),
  new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-2' }),
);

// ---------------- 1. Resumen ----------------
c.push(
  h1('1. Resumen', true),
  p('Marketing necesita un sistema para registrar su trabajo de principio a fin: quién pidió algo, quién lo hizo, cuántas veces se corrigió, quién lo aprobó y dónde quedó guardado. El sistema actual ("Universo Limablue" v3) no lo permite: los trabajos se quedan trabados "en revisión", no se pueden corregir y el equipo terminó usando Notion y WhatsApp.'),
  p('Se propone construir un **sistema nuevo, propio de la empresa**, instalado en un equipo dentro de la red y con los archivos guardados en la NAS de Marketing. No se migrará nada del sistema actual: se empieza desde cero.'),
  h3('Qué se gana'),
  vinieta('**Nada se queda trabado.** Si Gerencia aprueba por WhatsApp, llamada o en persona, alguien del equipo registra esa aprobación en el sistema en su nombre y el trabajo sigue avanzando.'),
  vinieta('**Correcciones con historial.** Cada corrección crea una versión nueva (v1, v2, v3) y se guarda el motivo. Las anteriores no se pierden.'),
  vinieta('**Cada subárea con su propio flujo.** Audiovisual y Diseño gráfico trabajan distinto y el sistema lo respeta.'),
  vinieta('**Solicitudes formales.** Las áreas piden por un formulario y reciben un código para seguir su pedido.'),
  vinieta('**Control para el Controller.** Todo cambio queda registrado con usuario, fecha y hora, y no se puede borrar.'),
  p('**Costo:** no se pagan licencias: todas las herramientas son gratuitas. Se usa un equipo de la empresa como servidor y la NAS que ya existe. El desarrollo lo hace el área de TI.'),
);

// ---------------- 2. Situación actual ----------------
c.push(
  h1('2. Situación actual y solución'),
  p('Lo siguiente salió de la reunión del 27 de noviembre de 2026 con Diseño gráfico y Audiovisual:'),
  tabla(['Qué pasa hoy', 'Qué hará el nuevo sistema'], [
    ['Solo el coordinador podía aprobar. Ya no hay coordinador y todo quedó "en revisión".', 'Aprueba Gerencia o Coordinación. Si Gerencia responde por WhatsApp, el equipo lo registra.'],
    ['No se puede corregir un trabajo; hay que crear uno nuevo.', 'Botón de corregir: se crea la versión siguiente y se guarda el motivo.'],
    ['Lo que se descarta se pierde.', 'Lo descartado se guarda con su motivo y cuenta como trabajo hecho.'],
    ['Los pedidos llegan de palabra o por chat.', 'Formulario de solicitud con código de seguimiento. Los pedidos verbales también se registran.'],
    ['Un solo formulario para todos, con opciones que no aplican (no hay vinil, panel ni portada).', 'Formularios según la subárea y el tipo de pieza.'],
    ['Grabación exige subir un archivo; Diseño solo puede subir JPG.', 'Grabación se registra con fecha y horas, sin archivo. Diseño sube cualquier formato.'],
    ['Cuentas por cargo, no por persona.', 'Una cuenta por persona. Se sabe quién hizo qué.'],
    ['Listas largas sin filtros ni avisos; el "reporte del día" muestra lo de ayer.', 'Filtros por día, mes, persona y estado, avisos al celular y un reporte del día correcto.'],
    ['Se trabaja doble: en el sistema y en Notion.', 'Un solo lugar. Notion se deja cuando el sistema esté en uso.'],
  ], [4600, 5038]),
);

// ---------------- 3. Quiénes lo usan ----------------
c.push(
  h1('3. Quiénes usan el sistema'),
  p('Cada persona tiene su propia cuenta. Lo que puede hacer depende de su **rol**. Un rol se puede dar por un tiempo: por ejemplo, Mayra es coordinadora temporal y, cuando llegue el nuevo coordinador, el rol pasa a él sin perder el historial.'),
  tabla(['Rol', 'Quién', 'Qué hace en el sistema'], [
    ['Gerencia', 'Dra. Yasica', 'Ve todo. Aprueba guiones, ediciones y solicitudes desde el celular.'],
    ['Coordinación', 'Mayra Zelada (temporal)', 'Aprueba solicitudes. Puede aprobar en lugar de Gerencia para no detener el trabajo.'],
    ['Líder audiovisual', 'Lizet Díaz, Sebastián Bracamonte', 'Revisa el trabajo audiovisual (también el propio) y guía a los practicantes.'],
    ['Diseño gráfico', 'Mayra Zelada', 'Hace las piezas gráficas y pide impresiones o compras a Compras.'],
    ['Realizador audiovisual', 'Lizet Díaz, Sebastián Bracamonte', 'Guion, preproducción, grabación y edición.'],
    ['Practicante', 'Mateo Palomino, Verónica Enciso, Diego Justiniani', 'Producción. Ve el trabajo del equipo, excepto lo marcado como confidencial.'],
    ['Compras y Logística', 'Renzo', 'Solo ve y atiende su bandeja de pedidos.'],
    ['Controller', 'Diego Párraga', 'Ve todo, reportes y registro de cambios. No edita.'],
    ['Administrador', 'Carlos Guzmán (Área de TI)', 'Usuarios, listas, respaldos y soporte.'],
  ], [2200, 3000, 4438]),
  espacio(),
  p('**Sin cuenta:** las áreas que piden trabajos (Recepción de cada sede, TI, Innovación, Contabilidad, Contact Center, Ingeniería Ortopédica, RRHH, Gerencia y Tesorería) usan el formulario. Cuando alguien pide de palabra, como Henry, Marketing registra el pedido como "verbal".'),
  p('**Sedes:** Paz Soldán, ONE, San Miguel, Lince y Los Olivos (atención); Surquillo (taller); CEJA (administrativa). Los lugares de eventos fuera de las sedes se agregan a mano.'),
);

// ---------------- 4. Flujos ----------------
c.push(
  h1('4. Cómo funcionará el trabajo'),
  p('Los flujos se muestran en diagramas de carriles: cada columna es una persona o área, y se leen de arriba hacia abajo.'),
  tabla(['Símbolo', 'Significado'], [
    ['Óvalo', 'Inicio o fin del proceso (el fin tiene borde grueso).'],
    ['Rectángulo blanco', 'Actividad que hace una persona.'],
    ['Rectángulo celeste', 'Acción que hace el sistema solo.'],
    ['Rombo', 'Decisión (Sí / No).'],
    ['Rectángulo con doble borde', 'Proceso que se detalla en otro diagrama.'],
    ['Nota amarilla', 'Aclaración.'],
  ], [3200, 6438]),
  h2('4.1 Solicitud de trabajo', true),
  p('Toda pieza empieza con una solicitud (ticket). La pide un área por el formulario o Marketing la registra si fue de palabra. Gerencia o Coordinación la aprueba (basta uno de los dos) y se asigna a un responsable. Al final, quien pidió da su conformidad; si no está conforme, indica qué corregir.'),
  ...figura('01_solicitud_ticket.png', 'Flujo de solicitud de trabajo (ticket)'),

  h2('4.2 Flujo audiovisual', true),
  p('Tiene seis etapas y **todas son obligatorias**: guion, preproducción, grabación, material, edición y publicación. El guion lo aprueba Gerencia (o Coordinación). La edición pasa dos filtros: primero el líder audiovisual y luego Gerencia. Si Gerencia pide cambios, indica desde qué etapa se rehace: solo la edición, otra etapa (por ejemplo, volver a grabar) o **todo desde el guion**, si el resultado final no convenció.'),
  ...figura('02_flujo_audiovisual.png', 'Flujo de producción audiovisual'),
  vinieta('**Grabación y material** solo se registran: fecha, horas, sede o lugar y quiénes participaron. No piden subir archivo.'),
  vinieta('**Edición** sí lleva archivo o enlace. Cada corrección es una versión nueva, sin crear otro registro.'),
  vinieta('**Rehacer todo:** el trabajo vuelve al guion y pasa otra vez por todas las etapas. Cada etapa crea su versión nueva y lo hecho antes queda guardado como historial.'),

  h2('4.3 Flujo de diseño gráfico', true),
  p('Diseño gráfico tiene **su propio flujo, separado de Audiovisual**, porque su trabajo es distinto. En todos los casos quien pidió la pieza la valida; después, el camino depende de lo que se entrega:'),
  tabla(['Tipo', 'Ejemplos', 'Qué pasa después de validarla'], [
    ['Digital', 'Post, historia, carrusel, portada, banner, presentación', 'Se publica o se entrega el archivo final.'],
    ['Impresa', 'Panel, vinil, flyer, brochure, etiqueta, afiche', 'Se pide a Compras (Renzo), que cotiza, imprime y lleva a la sede. Se registra la entrega o instalación con foto.'],
    ['Formato para áreas', 'Hoja membretada, contrato, consentimiento, receta, descanso médico, membresía', 'Se entrega el editable (Word o Excel) al área. Solo plantillas en blanco, nunca datos de pacientes.'],
  ], [1500, 3500, 4638]),
  ...figura('03_flujo_diseno_grafico.png', 'Flujo de diseño gráfico'),
  p('La gestión con proveedores, las reuniones, las activaciones en sedes y el apoyo en grabaciones no siguen este flujo: se registran como **actividades con horas**, para que también cuenten como trabajo.'),

  h2('4.4 Aprobaciones cuando Gerencia no entra al sistema', true),
  p('Gerencia no suele entrar al sistema, y hoy eso detiene todo. El sistema le avisa al celular; si no responde ahí, el equipo registra la respuesta que recibió por otro medio.'),
  ...figura('04_aprobacion_gerencia.png', 'Aprobación y registro de decisiones de Gerencia'),
  p('En resumen, hay tres salidas para que el trabajo no se detenga:'),
  numerada('**Registro en su nombre:** el líder o la coordinadora registra lo que respondió la doctora e indica el medio (WhatsApp, llamada, en persona). Puede adjuntar una captura.', 'salidas'),
  numerada('**Coordinación aprueba directamente** en lugar de Gerencia.', 'salidas'),
  numerada('**Delegación:** Gerencia deja a otra persona aprobando por un periodo.', 'salidas'),
  p('En todos los casos el sistema guarda quién decidió, quién lo registró, por qué medio y cuándo. Ese registro no se puede borrar y el Controller lo ve en un reporte aparte.'),

  h2('4.5 Pedidos a Compras', true),
  p('Cuando Marketing necesita una compra, una impresión, un traslado desde Surquillo o un chofer para un evento, crea un pedido (requerimiento) en el sistema. Renzo lo ve en su bandeja y va cambiando el estado hasta atenderlo. Así Marketing deja de buscar proveedores por su cuenta.'),
  ...figura('05_pedidos_compras.png', 'Pedidos a Compras y Logística'),
);

// ---------------- 5. Reglas ----------------
c.push(
  h1('5. Reglas principales', true),
  tabla(['N.°', 'Regla'], [
    ['1', 'Las solicitudes las aprueba Gerencia o Coordinación; basta uno de los dos.'],
    ['2', 'Una versión aprobada ya no se puede cambiar. Si hay que cambiarla, se crea una versión nueva.'],
    ['3', 'Toda observación o rechazo lleva un motivo.'],
    ['4', 'Si Gerencia responde fuera del sistema, se registra su decisión indicando el medio. Queda marcado y se reporta al Controller.'],
    ['5', 'En la revisión interna, el líder puede aprobar su propio trabajo. En el nivel de Gerencia, nadie aprueba lo que hizo.'],
    ['6', 'En Diseño gráfico valida quien pidió la pieza. Si lo dice de palabra, Diseño lo registra con el medio.'],
    ['7', 'Lo descartado no se borra: se guarda con su motivo y cuenta en el historial de la persona.'],
    ['8', 'Lo marcado como confidencial no lo ven los practicantes, salvo que participen en ese trabajo.'],
    ['9', 'No se guardan datos de pacientes (Ley N.° 29733).'],
    ['10', 'El uso de inteligencia artificial no es un tipo de trabajo, sino una casilla que se marca en cualquier trabajo.'],
  ], [700, 8938]),
);

// ---------------- 6. Módulos ----------------
c.push(
  h1('6. Módulos del sistema'),
  tabla(['Módulo', 'Para qué sirve', 'Quién lo usa'], [
    ['M1. Usuarios y seguridad', 'Cuentas, roles, permisos y acceso.', 'TI'],
    ['M2. Catálogos', 'Áreas, sedes, tipos de pieza, motivos y flujos. Se editan sin programar.', 'TI, Coordinación'],
    ['M3. Solicitudes', 'Formulario, código de seguimiento, aprobación y cierre.', 'Todas las áreas'],
    ['M4. Trabajos y flujos', 'Etapas, versiones, editor de guiones, descarte.', 'Marketing'],
    ['M5. Aprobaciones', 'Aprobar, observar o rechazar; registro de decisiones de Gerencia.', 'Gerencia, Coordinación, líderes'],
    ['M6. Archivos', 'Subida a la NAS en carpetas automáticas y vista previa en el celular.', 'Marketing, Gerencia'],
    ['M7. Actividades y calendario', 'Grabaciones, reuniones, eventos y gestiones con horas.', 'Marketing'],
    ['M8. Vistas y avisos', 'Filtros, contadores, reporte del día y avisos al celular.', 'Todos'],
    ['M9. Compras', 'Pedidos a Compras y su seguimiento.', 'Marketing, Renzo'],
    ['M10. Planificación y publicación', 'Grilla de contenidos, campañas y registro de lo publicado.', 'Marketing'],
    ['M11. Directorio', 'Proveedores y talentos (con sus autorizaciones).', 'Marketing, Renzo'],
    ['M12. Reportes y auditoría', 'Carga por persona, tiempos, correcciones y registro de cambios.', 'Controller, Gerencia'],
  ], [2700, 4738, 2200]),
);

// ---------------- 7. RF ----------------
const rf = (t, filas) => [h2(t), tabla(['Código', 'El sistema debe permitir…', 'Prioridad'], filas, [1000, 7538, 1100]), espacio()];
c.push(
  h1('7. Requerimientos funcionales', true),
  p('Prioridad: **Alta** = indispensable para empezar a usarlo. **Media** = se agrega en la fase siguiente. **Baja** = mejora para más adelante.'),
  ...rf('7.1 Usuarios y seguridad', [
    ['RF-01', 'Una cuenta por persona, con usuario y contraseña.', 'Alta'],
    ['RF-02', 'Dar y quitar roles con fecha de inicio y fin, sin perder el historial.', 'Alta'],
    ['RF-03', 'Mostrar a cada persona solo las opciones de su rol.', 'Alta'],
    ['RF-04', 'Bloquear la cuenta por unos minutos después de cinco intentos fallidos.', 'Alta'],
    ['RF-05', 'Mantener abierta la sesión de Gerencia en el celular por 30 días y poder cerrarla a distancia.', 'Alta'],
    ['RF-06', 'Que Gerencia delegue su aprobación por un periodo.', 'Media'],
  ]),
  ...rf('7.2 Solicitudes', [
    ['RF-07', 'Formulario de solicitud sin contraseña, solo dentro de la red de la empresa.', 'Alta'],
    ['RF-08', 'Dar un código a cada solicitud (TK-2026-00001) para consultar su estado.', 'Alta'],
    ['RF-09', 'Registrar pedidos verbales y pedidos entre Diseño y Audiovisual.', 'Alta'],
    ['RF-10', 'Aprobar o rechazar solicitudes (Gerencia o Coordinación).', 'Alta'],
    ['RF-11', 'Asignar subárea, responsable y prioridad; pedir más información o marcar duplicados.', 'Alta'],
    ['RF-12', 'Que el solicitante dé su conformidad o que Marketing la registre por él.', 'Alta'],
    ['RF-13', 'Que una solicitud genere varios trabajos.', 'Alta'],
  ]),
  ...rf('7.3 Trabajos y flujos', [
    ['RF-14', 'Elegir el flujo según la subárea y el tipo de pieza (audiovisual, gráfica digital, gráfica impresa o formato).', 'Alta'],
    ['RF-15', 'Mostrar en el formulario solo los campos que aplican al tipo de pieza (medidas, material, duración, red social).', 'Alta'],
    ['RF-16', 'Asignar responsable por trabajo y por etapa, y agregar implicados.', 'Alta'],
    ['RF-17', 'Manejar versiones por etapa (v1, v2…) con archivos, texto o enlace.', 'Alta'],
    ['RF-18', 'Escribir los guiones dentro del sistema, con historial.', 'Alta'],
    ['RF-19', 'Registrar grabación y material solo con fecha, horas, lugar y participantes.', 'Alta'],
    ['RF-20', 'Vincular una pieza impresa con su pedido a Compras y registrar la entrega o instalación con foto.', 'Alta'],
    ['RF-21', 'Descartar un trabajo indicando el motivo, sin borrarlo.', 'Alta'],
    ['RF-22', 'Marcar un trabajo como "usa IA" o "confidencial".', 'Alta'],
    ['RF-23', 'Pausar y reanudar un trabajo.', 'Media'],
  ]),
  ...rf('7.4 Aprobaciones', [
    ['RF-24', 'Avisar a quien debe aprobar cuando se envía una versión a revisión.', 'Alta'],
    ['RF-25', 'Aprobar, observar o rechazar con motivo, eligiendo desde qué etapa se rehace.', 'Alta'],
    ['RF-26', 'Registrar la decisión de Gerencia en su nombre, con el medio y una captura opcional.', 'Alta'],
    ['RF-27', 'Pantalla simple en el celular para Gerencia: pendientes, vista previa y botones de aprobar u observar.', 'Alta'],
    ['RF-28', 'Ver en cada trabajo el historial de decisiones: quién, qué, cuándo y por qué medio.', 'Alta'],
    ['RF-29', 'Comentarios con menciones (@persona).', 'Media'],
    ['RF-30', 'Comentar sobre un segundo exacto del video o una zona de la imagen.', 'Baja'],
  ]),
  ...rf('7.5 Archivos', [
    ['RF-31', 'Subir cualquier formato (AI, PSD, PDF, JPG, PNG, DOCX, XLSX, MP4, MOV), hasta 8 GB por archivo.', 'Alta'],
    ['RF-32', 'Guardar los archivos solos en la NAS, en carpetas por año, área, trabajo, etapa y versión (sección 11).', 'Alta'],
    ['RF-33', 'Crear miniaturas y una copia liviana de los videos para verlos en el celular.', 'Alta'],
    ['RF-34', 'Marcar la versión final aprobada como la única válida para publicar.', 'Media'],
    ['RF-35', 'Buscar archivos por etiquetas y detectar duplicados.', 'Media'],
  ]),
  ...rf('7.6 Actividades, vistas y avisos', [
    ['RF-36', 'Registrar actividades con horas: grabación, reunión, evento, activación, gestión con proveedores y apoyo.', 'Alta'],
    ['RF-37', 'Filtrar por día, semana, mes, estado, persona, área y sede; ocultar lo terminado.', 'Alta'],
    ['RF-38', 'Contadores por estado y reporte del día.', 'Alta'],
    ['RF-39', 'Calendario del equipo con colores por tipo de actividad.', 'Alta'],
    ['RF-40', 'Avisos en el celular: aprobaciones, correcciones, asignaciones, atrasos y solicitudes nuevas.', 'Alta'],
    ['RF-41', 'Plan semanal de grabaciones.', 'Media'],
    ['RF-42', 'Avisos por correo.', 'Media'],
  ]),
  ...rf('7.7 Compras', [
    ['RF-43', 'Crear pedidos a Compras (compra, impresión, ajuste de precio, traslado, movilidad, orden de servicio) ligados a un trabajo o evento.', 'Alta'],
    ['RF-44', 'Bandeja de Compras con estados: Pendiente, En gestión, Programado, Atendido y Observado.', 'Alta'],
    ['RF-45', 'Adjuntar cotizaciones, comprobantes y artes para impresión.', 'Alta'],
    ['RF-46', 'Detalle de artículos y precios, con registro de quién ajustó un precio y por qué.', 'Media'],
  ]),
  ...rf('7.8 Planificación, directorio y reportes', [
    ['RF-47', 'Registrar lo publicado, impreso, entregado o instalado, con canal, enlace y versión final.', 'Alta'],
    ['RF-48', 'Reporte de decisiones registradas en nombre de Gerencia.', 'Alta'],
    ['RF-49', 'Consultar el registro de cambios por trabajo, usuario y fecha.', 'Alta'],
    ['RF-50', 'Reportes de carga por persona, tiempo por etapa, correcciones y pedidos por área y sede.', 'Media'],
    ['RF-51', 'Grilla de contenidos por red social y fecha, y campañas que agrupen trabajos.', 'Media'],
    ['RF-52', 'Directorio de proveedores y de talentos con sus autorizaciones de imagen.', 'Media'],
    ['RF-53', 'Exportar reportes a Excel.', 'Media'],
  ]),
);

// ---------------- 8. RNF ----------------
c.push(
  h1('8. Requerimientos no funcionales'),
  tabla(['Código', 'Tema', 'Requerimiento'], [
    ['RNF-01', 'Ubicación', 'El sistema se instala en un equipo propio dentro de la red, conectado a un UPS. Los archivos van en la NAS de Marketing (\\\\192.168.0.100\\mktg).'],
    ['RNF-02', 'Acceso', 'Se usa solo dentro de la red de la empresa (todas las sedes). Desde fuera solo entra Gerencia, por un acceso seguro. La base de datos nunca queda expuesta.'],
    ['RNF-03', 'Contraseñas', 'Se guardan cifradas con bcrypt, un método que no permite recuperarlas; nadie, ni TI, puede leerlas.'],
    ['RNF-04', 'Conexión', 'Toda conexión va cifrada (HTTPS).'],
    ['RNF-05', 'Auditoría', 'Todo cambio queda registrado con usuario, fecha, hora, IP, y el antes y el después. Ese registro no se puede editar ni borrar.'],
    ['RNF-06', 'Respaldos', 'Copia diaria de la base de datos (se guardan 30 días), copia semanal fuera de la NAS y prueba de restauración cada mes.'],
    ['RNF-07', 'Rapidez', 'Las listas cargan en menos de un segundo. Los videos se ven en una copia liviana.'],
    ['RNF-08', 'Facilidad de uso', 'En español, con pocos pasos, adaptado al celular y que se pueda instalar como aplicación.'],
    ['RNF-09', 'Privacidad', 'Sin datos de pacientes. Los datos de talentos solo los ve quien tiene permiso (Ley N.° 29733).'],
    ['RNF-10', 'Mantenimiento', 'Código ordenado con el patrón MVC (sección 12), guardado con control de versiones, documentado y con pruebas automáticas de las reglas.'],
  ], [1100, 1700, 6838]),
);

// ---------------- 9. Infraestructura ----------------
c.push(
  h1('9. Infraestructura y costos'),
  tabla(['Componente', 'Dónde', 'Costo'], [
    ['Equipo servidor (aplicación y base de datos)', 'Rack de CEJA', 'Equipo existente'],
    ['NAS de Marketing (archivos y respaldos)', '\\\\192.168.0.100\\mktg', 'Equipo existente'],
    ['Red interna', 'Todas las sedes', 'Existente'],
    ['Acceso seguro para Gerencia desde el celular', 'Internet', 'Gratuito'],
    ['Software: PostgreSQL, Node.js, React, Docker', 'Equipo servidor', 'Gratuito (software libre)'],
  ], [4200, 2800, 2638]),
  espacio(),
  p('La NAS (WD My Cloud EX2 Ultra) solo guarda archivos; no tiene capacidad para ejecutar el sistema. Por eso el sistema corre en el equipo servidor.'),
  p('Para Gerencia no sirve una IP fija, porque en datos móviles la IP del celular cambia todo el tiempo. Se usará un acceso seguro con verificación por correo (Cloudflare Tunnel) o una VPN (WireGuard), ambos gratuitos.'),
);

// ---------------- 10. Base de datos ----------------
c.push(
  h1('10. Base de datos y auditoría'),
  p('La base de datos se diseñó desde cero. Tiene 56 tablas organizadas en 13 grupos (usuarios, solicitudes, flujos, archivos, compras, auditoría, etc.). El detalle técnico está en el diccionario de datos.'),
  p('La idea central es simple: **una solicitud** genera **trabajos**; cada trabajo pasa por **etapas**; cada etapa tiene **versiones** con sus **archivos**; y cada versión tiene sus **aprobaciones**.'),
  h3('Cómo se controla quién hizo qué'),
  numerada('Cada registro guarda quién lo creó, quién lo cambió por última vez y cuándo.', 'aud'),
  numerada('Un registro general guarda automáticamente cada cambio, con el antes y el después. Nadie lo puede editar ni borrar, ni siquiera TI desde el sistema.', 'aud'),
  numerada('Una línea de tiempo guarda cada cambio de estado de solicitudes, trabajos y etapas. De ahí salen el reporte del día y los tiempos.', 'aud'),
  espacio(),
  p('Las reglas importantes están dentro de la propia base de datos, no solo en las pantallas. Se probó, por ejemplo, que no deja modificar una versión aprobada, ni borrar una aprobación, ni registrar una decisión de Gerencia sin indicar el medio.'),
);

// ---------------- 11. Archivos en la NAS ----------------
c.push(
  h1('11. Archivos en la NAS', true),
  p('Hoy cada persona guarda los archivos en la NAS como puede, y encontrar la versión buena de una pieza depende de preguntar a quien la hizo. En el sistema nuevo **nadie elige la carpeta ni el nombre**: al subir un archivo, el sistema lo guarda solo en el lugar que le corresponde y con un nombre que dice a qué trabajo pertenece.'),
  p('Todo se ordena con el **código del trabajo** (por ejemplo **TR-2026-00042**), que el sistema asigna al crearlo. Ese código es el mismo en la pantalla, en la carpeta y en el nombre de cada archivo.'),
  h3('Estructura de carpetas'),
  arbol([
    ['\\\\192.168.0.100\\mktg\\', ''],
    ['├── Sistema\\', 'Lo llena solo el sistema'],
    ['│   ├── 2026\\', 'Año en que se creó el trabajo'],
    ['│   │   ├── AV\\', 'Producción audiovisual'],
    ['│   │   │   └── TR-2026-00042_reel-plantillas\\', 'Un trabajo'],
    ['│   │   │       ├── LEEME.txt', 'Datos del trabajo'],
    ['│   │   │       ├── 1_GUION\\v1\\  v2\\', 'Una carpeta por versión'],
    ['│   │   │       ├── 2_PREPRODUCCION\\v1\\', ''],
    ['│   │   │       ├── 5_EDICION\\v1\\  v2\\  v3\\', ''],
    ['│   │   │       ├── EVIDENCIAS\\', 'Capturas de aprobaciones'],
    ['│   │   │       └── FINAL\\', 'Copia de la versión aprobada'],
    ['│   │   └── DIS\\', 'Diseño gráfico'],
    ['│   │       └── TR-2026-00057_banner-escolar\\', ''],
    ['│   │           ├── 1_DISENO\\v1\\  v2\\', ''],
    ['│   │           ├── EVIDENCIAS\\', ''],
    ['│   │           └── FINAL\\', ''],
    ['│   ├── Solicitudes\\2026\\TK-2026-00031\\', 'Adjuntos que envía el área'],
    ['│   ├── Compras\\2026\\RQ-2026-00008\\', 'Cotizaciones y comprobantes'],
    ['│   ├── Talentos\\', 'Autorizaciones de imagen'],
    ['│   ├── Licencias\\', 'Música, tipografías, bancos'],
    ['│   ├── _vistas\\', 'Miniaturas y videos livianos'],
    ['│   └── _papelera\\', 'Lo borrado en el sistema'],
    ['├── Material_bruto\\', 'Lo copia el equipo audiovisual'],
    ['│   └── 2026\\TR-2026-00042_reel-plantillas\\', 'Clips de cámara'],
    ['└── Respaldos\\', 'Copias de la base (solo TI)'],
  ], 49),
  nota('Las etapas llevan el número de su orden en el flujo, para que en el Explorador salgan en ese orden. Grabación y Publicación no tienen carpeta porque no llevan archivos; solo se registran.'),
  h3('Cómo se nombra cada cosa'),
  tabla(['Qué', 'Cómo se nombra', 'Ejemplo'], [
    ['Carpeta del trabajo', 'Código + título corto', 'TR-2026-00042_reel-plantillas'],
    ['Carpeta de etapa', 'Orden + etapa', '5_EDICION'],
    ['Carpeta de versión', 'v + número', 'v2'],
    ['Archivo', 'Código + etapa + versión + nombre con que se subió', 'TR-2026-00042_EDICION_v2_reel-vertical.mp4'],
    ['Archivo final', 'Código + FINAL + título corto', 'TR-2026-00042_FINAL_reel-plantillas.mp4'],
    ['Material en bruto', 'Se deja el nombre de la cámara', 'C0012.MP4'],
  ], [2300, 3238, 4100]),
  espacio(80),
  p('El título corto se arma solo a partir del título del trabajo: en minúsculas, sin tildes ni ñ, con guiones en vez de espacios y de 30 caracteres como máximo. Así las rutas no son muy largas y los archivos abren en cualquier equipo. El nombre original del archivo se guarda en el sistema.'),
  h3('Cómo funciona, paso a paso'),
  numerada('Cuando se asigna un trabajo, el sistema crea su carpeta y un archivo **LEEME.txt** con el título, el área que lo pidió, la solicitud de origen (TK), el responsable, las fechas y el estado. El LEEME se actualiza solo.', 'nas'),
  numerada('Cuando alguien sube una versión desde el sistema, el archivo se guarda en la carpeta de su etapa y versión, ya con su nombre.', 'nas'),
  numerada('Para el material en bruto, el sistema crea la carpeta con el mismo código en **Material_bruto** y el equipo copia ahí los clips desde su equipo, sin pasar por el navegador (son archivos muy pesados). Al cerrar la etapa Material, el sistema registra cuántos archivos hay y cuánto pesan.', 'nas'),
  numerada('Cuando Gerencia aprueba la versión final, el sistema copia ese archivo a **FINAL**. Lo que se publica siempre sale de ahí.', 'nas'),
  numerada('Si se piden cambios o se rehace todo, se crean versiones nuevas (v3, v4…) en las mismas carpetas. Nada se reemplaza ni se borra.', 'nas'),
  numerada('Si algo se elimina en el sistema, el archivo pasa a **_papelera** y se borra del todo a los 90 días.', 'nas'),
  h3('Cómo se ubica el trabajo del equipo'),
  vinieta('**Desde el sistema:** cada trabajo muestra la ruta de su carpeta con un botón **Copiar ruta**, para pegarla en el Explorador de Windows.'),
  vinieta('**Desde la NAS:** el nombre de la carpeta empieza con el código; buscándolo en el sistema se ve todo el historial. El LEEME.txt dice de qué se trata sin entrar al sistema.'),
  vinieta('**Desde un archivo suelto** (por ejemplo, reenviado por WhatsApp o correo): su nombre dice a qué trabajo, etapa y versión pertenece.'),
  vinieta('**Por área y año:** basta abrir Sistema\\2026\\AV o Sistema\\2026\\DIS. Para filtrar por persona, mes, estado o área que pidió, se usan los filtros y reportes del sistema.'),
  h3('Reglas'),
  vinieta('Dentro de **Sistema** nadie crea, mueve ni renombra carpetas o archivos a mano. Cada noche el sistema revisa que todo esté en su lugar y avisa a TI si falta o cambió algo.'),
  vinieta('El equipo puede abrir y copiar archivos de Sistema, pero no cambiarlos ni borrarlos. **Talentos** y **Respaldos** solo los abre TI y el sistema, porque tienen datos personales. Como esta NAS da permisos por carpeta compartida, TI creará esas carpetas como compartidas aparte donde haga falta.'),
  vinieta('Si cambia el título de un trabajo, la carpeta no se renombra: lo que manda es el código.'),
  vinieta('El material en bruto está aparte porque es lo que más espacio ocupa. Así se puede limpiar o pasar a un disco externo sin tocar los archivos finales.'),
  vinieta('Las carpetas que el equipo ya tiene en la NAS no se mueven ni se tocan. Desde que arranque el sistema, los trabajos nuevos se guardan solo en Sistema.'),
);

// ---------------- 12. Organización del código ----------------
c.push(
  h1('12. Organización del código (MVC)', true),
  p('El sistema actual está casi todo en un solo archivo **index.html**: pantallas, reglas y datos mezclados. Así, cualquier cambio pequeño puede romper otra parte y es difícil que otra persona lo mantenga.'),
  p('El proyecto se reorganiza con el patrón **MVC (Modelo, Vista, Controlador)**, que separa el código en partes con una sola tarea cada una:'),
  tabla(['Parte', 'Qué hace', 'Ejemplo'], [
    ['**Modelo**', 'Lee y guarda datos en la base de datos.', 'Guardar una solicitud nueva.'],
    ['**Vista**', 'Lo que ve el usuario: pantallas y formularios.', 'El formulario de solicitud.'],
    ['**Controlador**', 'Recibe lo que hace el usuario, revisa permisos y decide qué responder.', 'Recibir la solicitud y devolver su código.'],
    ['Servicios (apoyo)', 'Reglas del negocio, para no repetirlas en cada controlador.', 'Dar el código TK, avisar a Gerencia.'],
  ], [2000, 4338, 3300]),
  h3('Estructura de carpetas'),
  arbol([
    ['sistema-marketing/', ''],
    ['├── backend/', 'Servidor: controladores, reglas y modelos'],
    ['│   ├── src/', ''],
    ['│   │   ├── config/', 'Conexión a la base de datos, NAS y correo'],
    ['│   │   ├── routes/', 'Direcciones de la API (/api/solicitudes, ...)'],
    ['│   │   ├── controllers/', 'Controladores: reciben y responden'],
    ['│   │   ├── services/', 'Reglas: flujos, aprobaciones, avisos'],
    ['│   │   ├── models/', 'Modelos: lectura y escritura en la base'],
    ['│   │   ├── middlewares/', 'Sesión, permisos y registro de accesos'],
    ['│   │   ├── utils/', 'Funciones de apoyo (fechas, archivos)'],
    ['│   │   └── app.ts', 'Arranque del servidor'],
    ['│   └── tests/', 'Pruebas automáticas'],
    ['├── frontend/', 'Vistas: lo que ve el usuario'],
    ['│   ├── public/', 'Íconos y archivo para instalar la app'],
    ['│   └── src/', ''],
    ['│       ├── pages/', 'Una pantalla por módulo'],
    ['│       ├── components/', 'Piezas reutilizables (tablas, formularios)'],
    ['│       ├── services/', 'Comunicación con el servidor'],
    ['│       ├── styles/', 'Colores y estilos'],
    ['│       └── main.tsx', 'Arranque de la aplicación'],
    ['├── database/', ''],
    ['│   ├── 01_esquema.sql', 'Crea la base de datos'],
    ['│   ├── 02_datos_iniciales.sql', 'Roles, catálogos y flujos'],
    ['│   └── migraciones/', 'Cambios futuros, numerados'],
    ['├── docs/', 'Este plan, diccionario de datos y diagramas'],
    ['├── docker-compose.yml', 'Instalación en el equipo servidor'],
    ['└── .env.example', 'Modelo de configuración (sin claves)'],
  ]),
  espacio(),
  p('Cada módulo tiene un archivo en cada capa. Por ejemplo, Solicitudes: **solicitudes.routes.ts**, **solicitudes.controller.ts**, **solicitudes.service.ts**, **solicitud.model.ts** y la pantalla **pages/Solicitudes.tsx**. Si hay que corregir algo, se sabe dónde buscar.'),
  h3('Ejemplo: un área envía una solicitud'),
  numerada('La **vista** muestra el formulario y envía los datos.', 'mvc'),
  numerada('La **ruta** /api/solicitudes lleva el pedido al **controlador**.', 'mvc'),
  numerada('El controlador revisa permisos y datos, y llama al **servicio**, que aplica las reglas (código TK, aviso a quien aprueba).', 'mvc'),
  numerada('El **modelo** guarda la solicitud; la auditoría se registra sola en la base de datos.', 'mvc'),
  numerada('El controlador responde y la vista muestra el código de seguimiento.', 'mvc'),
  h3('Qué se gana'),
  vinieta('Cada archivo tiene una sola tarea: es fácil encontrar y corregir un error.'),
  vinieta('Cambiar una pantalla no rompe las reglas ni la base de datos.'),
  vinieta('Otra persona de TI puede entender y mantener el sistema.'),
  vinieta('Se pueden hacer pruebas automáticas por partes.'),
);

// ---------------- 12. Pantallas ----------------
c.push(
  h1('13. Rediseño de las pantallas'),
  p('Las pantallas del sistema actual tienen muchas cosas amontonadas: demasiadas opciones en una misma vista, listas largas y campos que nadie usa (por ejemplo vinil, panel o portada). Eso marea y hace perder tiempo.'),
  p('Las pantallas **se reestructuran por completo**, buscando un mejor orden y según lo que realmente necesitan la empresa y cada persona. Los criterios son:'),
  vinieta('**Cada persona ve solo lo que usa.** El menú y la pantalla de inicio dependen del rol.'),
  vinieta('**Se quitan las opciones que no se usan.** Los formularios muestran solo los campos del tipo de pieza elegido.'),
  vinieta('**Una tarea principal por pantalla**, con pocos botones y lo importante arriba.'),
  vinieta('**Filtros en vez de listas largas:** por día, mes, persona y estado.'),
  vinieta('**Diseño limpio y parejo:** mismos colores, botones y ubicaciones en todas las pantallas, y adaptado al celular.'),
  vinieta('**Personajes de la marca:** los nueve personajes en 3D de la "Oficina IA" del sistema anterior (Pietro, Pia y compañía) acompañan el saludo del inicio, el ingreso, los estados vacíos y los mensajes de logro. Son solo un apoyo visual: no reemplazan texto ni botones, no se animan solos y cada persona puede ocultarlos. Marketing confirma cuáles son oficiales.'),
  h3('Qué ve cada uno al entrar'),
  tabla(['Rol', 'Pantalla de inicio'], [
    ['Gerencia', 'Lo pendiente de aprobar, con botones de aprobar u observar.'],
    ['Coordinación', 'Solicitudes nuevas y trabajos atrasados.'],
    ['Equipo de Marketing y practicantes', 'Mis trabajos de hoy y de la semana, y el calendario del equipo.'],
    ['Compras y Logística', 'Su bandeja de pedidos por estado.'],
    ['Controller', 'Reportes y registro de cambios.'],
    ['Áreas que piden trabajos', 'El formulario de solicitud y el estado de lo que pidieron.'],
  ], [3200, 6438]),
  espacio(),
  p('Antes de programar se muestran **bocetos** al equipo para validarlos, y en el piloto se ajusta lo que haga falta. Más adelante se agregan pantallas u opciones solo cuando la empresa o el personal las necesiten.'),
);

// ---------------- 13. Plan ----------------
c.push(
  h1('14. Plan de trabajo', true),
  p('El desarrollo lo hace el área de TI por fases. Cada fase se entrega y se valida antes de pasar a la siguiente.'),
  tabla(['Fase', 'Qué se entrega', 'Valida'], [
    ['0. Validación', 'Este documento revisado con el equipo de Marketing y aprobado por el Controller. Bocetos de las pantallas principales.', 'Marketing, Controller'],
    ['1. Base', 'Usuarios y roles, catálogos, base de datos con auditoría y formulario de solicitudes.', 'Coordinación'],
    ['2. Flujos', 'Flujos de Audiovisual y Diseño gráfico, versiones, aprobaciones y pantalla de Gerencia en el celular.', 'Líderes, Gerencia'],
    ['3. Archivos y actividades', 'Guardado en la NAS, vista previa de videos, calendario y registro de horas.', 'Equipo de Marketing'],
    ['4. Operación', 'Filtros, reporte del día, avisos, bandeja de Compras y reportes.', 'Marketing, Renzo, Controller'],
    ['5. Piloto', 'Uso real junto con el sistema actual, ajustes, capacitación por rol y prueba de respaldos.', 'Todos'],
    ['6. Puesta en marcha', 'Se deja de usar Notion y el sistema actual (se guarda un respaldo).', 'Controller'],
    ['7. Mejoras', 'Grilla de contenidos, campañas, directorio y comentarios sobre video.', 'Marketing'],
  ], [2300, 5238, 2100]),
  espacio(),
  h3('Cómo sabremos que funciona'),
  vinieta('Todas las piezas de Marketing pasan por el sistema.'),
  vinieta('Ningún trabajo pasa más de tres días hábiles en revisión.'),
  vinieta('Toda aprobación tiene responsable y medio registrado.'),
  vinieta('Cualquier archivo final se encuentra en menos de un minuto.'),
);

// ---------------- 12. Riesgos ----------------
c.push(
  h1('15. Riesgos'),
  tabla(['Riesgo', 'Probabilidad', 'Qué hacemos'], [
    ['Gerencia no aprueba en el sistema y el trabajo se detiene.', 'Alta', 'Registro de su decisión por el equipo, aprobación de Coordinación y delegación.'],
    ['Falla el equipo servidor.', 'Media', 'UPS, respaldo diario y reinstalación en otro equipo en menos de una hora.'],
    ['La NAS se llena o falla un disco.', 'Media', 'Revisar el espacio, respaldo fuera de la NAS y limpieza del material en bruto.'],
    ['El equipo sigue usando Notion.', 'Media', 'Piloto corto y fecha de cierre acordada con el equipo.'],
    ['El desarrollo depende de una sola persona.', 'Media', 'Entregas por fases y código documentado.'],
  ], [3700, 1300, 4638]),
);

// ---------------- documento ----------------
const numeracion = ref => ({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] });

const doc = new Document({
  creator: 'Área de TI - Limablue',
  title: 'Sistema de Gestión de Marketing - Plan de desarrollo, flujos y requerimientos',
  styles: {
    default: { document: { run: { font: FUENTE, size: 22 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FUENTE, size: 30, bold: true, color: AZUL },
        paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0,
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: AZUL_CLARO, space: 4 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FUENTE, size: 25, bold: true, color: '2E74B5' },
        paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FUENTE, size: 22, bold: true, color: '404040' },
        paragraph: { spacing: { before: 160, after: 100 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'vinietas', levels: [
        { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1000, hanging: 300 } } } },
      ] },
      numeracion('salidas'), numeracion('aud'), numeracion('pend'), numeracion('mvc'), numeracion('nas'),
    ],
  },
  sections: [{
    properties: {
      page: { size: { width: 11906, height: 16838 }, margin: { top: 1418, bottom: 1134, left: 1134, right: 1134, header: 567, footer: 567 } },
      titlePage: true,
    },
    headers: {
      default: new Header({ children: [new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: ANCHO }],
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: GRIS_BORDE, space: 4 } },
        children: [
          new TextRun({ text: 'Limablue · Área de TI', size: 17, color: GRIS }),
          new TextRun({ text: '\tSistema de Gestión de Marketing · Plan y requerimientos', size: 17, color: GRIS }),
        ] })] }),
      first: new Header({ children: [new Paragraph({ children: [] })] }),
    },
    footers: {
      default: new Footer({ children: [new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: ANCHO }],
        children: [
          new TextRun({ text: 'Uso interno', size: 17, color: GRIS }),
          new TextRun({ children: ['\tPágina ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES], size: 17, color: GRIS }),
        ] })] }),
      first: new Footer({ children: [new Paragraph({ children: [] })] }),
    },
    children: c,
  }],
});

Packer.toBuffer(doc).then(b => { fs.writeFileSync(SALIDA, b); console.log('ok', SALIDA, b.length); });
