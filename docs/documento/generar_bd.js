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
function arbol(lineas) {
  return new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: [ANCHO],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: ANCHO, type: WidthType.DXA },
      borders: { top: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' },
                 left: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' } },
      shading: { fill: 'F7F7F7', type: ShadingType.CLEAR, color: 'auto' },
      margins: { top: 120, bottom: 120, left: 200, right: 120 },
      children: lineas.map(([ruta, desc]) => new Paragraph({ spacing: { after: 0, line: 240 }, children: [
        new TextRun({ text: ruta.padEnd(36, ' '), font: 'Consolas', size: 17, color: '262626' }),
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

// ===================== Documentación de la base de datos =====================
// Uso: node generar_bd.js <salida.docx> <carpeta_figuras> <bd.json>
const BD = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
const COMUNES = ['creado_en', 'creado_por', 'actualizado_en', 'actualizado_por'];
const tablasR = BD.tablas.filter(t => !t.vista);
const vistas = BD.tablas.filter(t => t.vista);
const nCols = tablasR.reduce((a, t) => a + t.columnas.length, 0);
const nFk = tablasR.reduce((a, t) => a + t.columnas.filter(c => c.fk && !COMUNES.includes(c.col)).length, 0);

const TIPOS = { 'timestamp with time zone': 'timestamptz', 'time without time zone': 'time', 'character(1)': 'char(1)', 'character(3)': 'char(3)', 'character(11)': 'char(11)' };
const tipo = t => TIPOS[t] ?? t;

// Limpia una restricción CHECK para que se lea mejor
function regla(def) {
  let s = def.replace(/^CHECK \((.*)\)$/s, '$1').replace(/::(text|numeric|integer|bigint|date)\b/g, '').replace(/\((\d+)\)/g, '$1');
  const m = s.match(/^\(?(\w+) = ANY \(ARRAY\[(.*)\]\)\)?$/);
  if (m) return `**${m[1]}** solo admite: ${m[2].replace(/'/g, '').split(', ').join(', ')}`;
  while (/^\((.*)\)$/.test(s) && !/^\(.*\)\s*(OR|AND)\s*\(.*\)$/.test(s)) s = s.slice(1, -1);
  return s;
}

// Tabla de diccionario (letra más chica, nombres de columna en Consolas)
function tablaDic(encabezados, filas, anchos, monoCols = [0], juntas = 3) {
  const celda = (texto, ancho, esEnc, fila, mono, total) => new TableCell({
    width: { size: ancho, type: WidthType.DXA }, borders: bordes, verticalAlign: VerticalAlign.CENTER,
    shading: esEnc ? { fill: AZUL, type: ShadingType.CLEAR, color: 'auto' }
                   : (fila % 2 === 1 ? { fill: 'F2F6FA', type: ShadingType.CLEAR, color: 'auto' } : undefined),
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new Paragraph({ spacing: { after: 0, line: 240 }, keepNext: esEnc || (fila < juntas - 1 && fila < total - 1),
      children: esEnc ? runs(String(texto), { bold: true, color: 'FFFFFF', size: 17 })
                      : runs(String(texto ?? ''), mono ? { font: 'Consolas', size: 16 } : { size: 17 }) })],
  });
  return new Table({
    width: { size: anchos.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: anchos,
    rows: [
      new TableRow({ tableHeader: true, children: encabezados.map((e, i) => celda(e, anchos[i], true, -1, false, filas.length)) }),
      ...filas.map((f, n) => new TableRow({ cantSplit: true, children: f.map((c, i) => celda(c, anchos[i], false, n, monoCols.includes(i), filas.length)) })),
    ],
  });
}
const codigo = t => new Paragraph({ spacing: { after: 40, line: 240 }, indent: { left: 300 },
  children: runs(t, { font: 'Consolas', size: 16, color: '262626' }) });
const vinietaChica = t => new Paragraph({ numbering: { reference: 'vinietas', level: 0 }, spacing: { after: 30, line: 240 }, children: runs(t, { size: 18 }) });

const c = [];

// ---------------- Portada ----------------
c.push(
  espacio(1800),
  new Paragraph({ children: [new TextRun({ text: 'LIMABLUE', bold: true, size: 28, color: AZUL, characterSpacing: 60 })] }),
  new Paragraph({ spacing: { after: 600 }, children: [new TextRun({ text: 'Área de Tecnologías de la Información', size: 22, color: GRIS })] }),
  new Paragraph({ children: [new TextRun({ text: 'Sistema de Gestión de Marketing', bold: true, size: 52, color: AZUL })] }),
  new Paragraph({ spacing: { after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: AZUL, space: 8 } },
    children: [new TextRun({ text: 'Documentación de la base de datos', size: 32, color: '404040' })] }),
  espacio(1400),
  tabla(['Dato', 'Detalle'], [
    ['Documento', 'Estructura, diccionario de datos y auditoría de la base de datos'],
    ['Fecha', '1 de diciembre de 2026'],
    ['Motor', 'PostgreSQL 16'],
    ['Elaborado por', 'Área de TI'],
    ['Dirigido a', 'Área de TI · Controller · Gerente de Innovación'],
    ['Clasificación', 'Uso interno'],
  ], [2400, 7238]),
  salto(),
  titulo('Contenido'),
  new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-2' }),
);

// ---------------- 1. Introducción ----------------
c.push(
  h1('1. Introducción', true),
  p('Este documento describe la base de datos del nuevo Sistema de Gestión de Marketing: cómo está organizada, qué guarda cada tabla, cómo se registra quién hizo cada cambio y qué reglas aplica la propia base de datos. Acompaña al documento "Plan de desarrollo, flujos y requerimientos".'),
  h3('Tamaño de la base'),
  tabla(['Concepto', 'Cantidad'], [
    ['Esquemas (grupos de tablas)', String(BD.esquemas.length)],
    ['Tablas', String(tablasR.length)],
    ['Columnas', String(nCols)],
    ['Relaciones entre tablas (llaves foráneas)', String(nFk)],
    ['Vistas para reportes', String(vistas.length)],
    ['Índices', String(BD.total_indices)],
    ['Funciones y reglas automáticas', String(BD.funciones.length)],
  ], [6638, 3000]),
);

// ---------------- 2. Organización ----------------
const nTab = e => tablasR.filter(t => t.esquema === e).length;
c.push(
  h1('2. Cómo está organizada'),
  h2('2.1 Esquemas'),
  p('Las tablas se agrupan en esquemas según el tema. Así se ubican rápido y se pueden dar permisos por grupo.'),
  tablaDic(['Esquema', 'Para qué sirve', 'Tablas'],
    BD.esquemas.map(e => [e.esquema, e.descr, e.esquema === 'rep' ? `${vistas.length} vistas` : String(nTab(e.esquema))]),
    [1500, 6738, 1400]),
  h2('2.2 Modelo principal'),
  p('El corazón de la base es una cadena simple: una **solicitud** (ticket) genera uno o más **trabajos**; cada trabajo pasa por **etapas**; cada etapa tiene **versiones** (v1, v2, v3…) con sus **archivos**; y cada versión recibe **aprobaciones**. Las etapas y los niveles de aprobación salen de una **plantilla de flujo** (audiovisual, diseño digital, impreso o formato), que se puede cambiar sin programar.'),
  ...figura('er_nucleo.png', 'Modelo principal: solicitudes, trabajos, etapas, versiones y aprobaciones'),
  tablaDic(['Símbolo en la línea', 'Significado'], [
    ['Pata de gallo (tres líneas)', 'Lado "muchos": un trabajo tiene muchas etapas.'],
    ['Dos barras', 'Lado "uno", obligatorio: toda etapa pertenece a un trabajo.'],
    ['Barra y círculo', 'Lado "uno", opcional: un trabajo puede venir o no de una solicitud.'],
  ], [3000, 6638], []),
  nota('El diagrama muestra solo las tablas principales. El diagrama completo de las 56 tablas está en 04_diagrama.dbml.'),
  h2('2.3 Convenciones'),
  vinieta('**Nombres en español**, en minúsculas y en singular: seg.persona, flujo.trabajo.'),
  vinieta('Cada tabla tiene un **id** numérico automático. Las relaciones se llaman como la tabla a la que apuntan más _id: trabajo_id, persona_id.'),
  vinieta('Casi todas las tablas tienen cuatro **columnas de control**: creado_en, creado_por, actualizado_en y actualizado_por. Las llena la base sola. Para no repetirlas, no se listan en el diccionario.'),
  vinieta('Las **fechas y horas** se guardan con zona horaria (timestamptz) y los reportes usan la hora de Lima.'),
  vinieta('Los **estados** son textos fijos (por ejemplo pendiente, en_revision, aprobada) y la base rechaza cualquier otro valor.'),
  vinieta('Los **campos que varían por tipo de pieza** (medidas, duración, red social…) van en una columna datos de tipo JSONB, para no crear una columna por cada caso.'),
  vinieta('Los **códigos legibles** (TK-2026-00001 para solicitudes) los da la base, sin repetirse aunque dos personas guarden a la vez.'),
  vinieta('**Nada se borra de verdad** cuando importa: los registros se desactivan (activo = false) o se marcan como descartados con su motivo.'),
  vinieta('Lo **confidencial** se marca con la columna confidencial; los practicantes no lo ven.'),
);

// ---------------- 3. Auditoría ----------------
c.push(
  h1('3. Auditoría: quién hizo qué', true),
  p('La auditoría la hace la propia base de datos, no las pantallas. Por eso funciona igual sin importar desde dónde se haga el cambio.'),
  h2('3.1 Registro de cambios'),
  p('Cada vez que se crea, modifica o elimina una fila, se guarda automáticamente una línea en **aud.registro_cambio** con:'),
  vinieta('Tabla y registro afectado, y el tipo de operación (alta, cambio o baja).'),
  vinieta('Los datos **antes** y **después** del cambio, y la lista de campos que cambiaron.'),
  vinieta('El usuario que lo hizo, su IP, la fecha y la hora.'),
  p('Las contraseñas y otros datos secretos **nunca** se copian al registro. Tampoco se auditan las tablas que ya son una bitácora (sesiones, notificaciones, correlativos e historiales), para no duplicar información.'),
  h2('3.2 Historial de estados'),
  p('Cada cambio de estado de solicitudes, trabajos, etapas, versiones, pedidos a Compras y grilla de contenidos se guarda en **flujo.historial_estado**, con el estado anterior, el nuevo, quién y cuándo. De aquí salen el reporte del día y los tiempos por etapa.'),
  h2('3.3 Tablas que no se pueden modificar ni borrar'),
  p('Estas tablas solo aceptan registros nuevos. Si alguien intenta cambiar o borrar una fila, la base lo rechaza, incluso si lo intenta TI desde el sistema:'),
  tablaDic(['Tabla', 'Qué guarda'], [
    ['flujo.aprobacion', 'Cada decisión de aprobar, observar o rechazar.'],
    ['flujo.historial_estado', 'Cada cambio de estado.'],
    ['aud.registro_cambio', 'Cada cambio de datos, con el antes y el después.'],
    ['aud.evento_seguridad', 'Ingresos, intentos fallidos, bloqueos, cambios de rol y descargas.'],
  ], [3000, 6638]),
  h2('3.4 Cómo sabe la base quién está trabajando'),
  p('Al guardar algo, el sistema le indica a la base el usuario y la IP de quien lo hace, solo para esa operación. Las funciones aud.usuario_actual() y aud.ip_actual() leen ese dato y lo usan en la auditoría y en las columnas de control.'),
  h2('3.5 Contraseñas'),
  p('Solo se guarda el resultado de pasar la contraseña por **bcrypt** (costo 12, con sal), en seg.usuario.hash_contrasena. Con ese valor no se puede recuperar la contraseña original: nadie la puede leer, ni siquiera TI. Si alguien la olvida, se le asigna una nueva.'),
);

// ---------------- 4. Reglas ----------------
c.push(
  h1('4. Reglas que aplica la base de datos', true),
  p('Las reglas más importantes están dentro de la base, no solo en las pantallas. Así no se pueden saltar por error.'),
  tablaDic(['Regla', 'Dónde', 'Qué hace'], [
    ['Versión aprobada bloqueada', 'flujo.fn_bloquear_version_aprobada', 'Una versión aprobada no se modifica ni se borra. Para cambiarla, Gerencia la manda a rehacer y se crea una versión nueva.'],
    ['Archivos bloqueados', 'flujo.fn_bloquear_archivos_version', 'No se agregan ni quitan archivos de una versión aprobada.'],
    ['Aprobación válida', 'flujo.fn_validar_aprobacion', 'Si alguien registra la decisión de otra persona (por ejemplo, la de Gerencia por WhatsApp), exige indicar el medio. Impide que alguien apruebe su propio trabajo donde no está permitido.'],
    ['Solo inserción', 'aud.fn_solo_insercion', 'Impide modificar o borrar aprobaciones, historiales y registros de auditoría.'],
    ['Registro de cambios', 'aud.fn_auditar', 'Guarda el antes y el después de cada cambio, sin datos secretos.'],
    ['Historial de estados', 'aud.fn_historial_estado', 'Anota cada cambio de estado con quién y cuándo.'],
    ['Sello de actualización', 'aud.fn_sello_actualizado', 'Llena actualizado_en y actualizado_por en cada cambio.'],
    ['Códigos correlativos', 'cfg.siguiente_codigo', 'Da el siguiente código (TK-2026-00001) sin repetir.'],
  ], [2300, 3100, 4238], [1]),
  espacio(),
  p('Además, cada tabla tiene sus propias validaciones (valores permitidos, fechas coherentes, montos no negativos). Se detallan en el diccionario, debajo de cada tabla.'),
);

// ---------------- 5. Diccionario ----------------
c.push(
  h1('5. Diccionario de datos', true),
  p('Para cada tabla se indica para qué sirve y qué columnas tiene. No se repiten las cuatro columnas de control (creado_en, creado_por, actualizado_en, actualizado_por).'),
  h3('Cómo leer las tablas'),
  tablaDic(['Término', 'Qué significa'], [
    ['**PK** (llave primaria)', 'La columna que identifica cada fila, como el DNI identifica a una persona. No se repite ni queda vacía.'],
    ['**FK** (llave foránea)', 'La columna no guarda un nombre, sino el **id** de una fila de otra tabla. Así las tablas se conectan sin copiar datos. La columna "Se relaciona con" dice a qué tabla apunta.'],
    ['**UQ** (único)', 'El valor no se puede repetir en la tabla, por ejemplo un código o un correo.'],
    ['**Obligatorio**', '"Sí" si la columna no puede quedar vacía.'],
  ], [2400, 7238], []),
  h3('Ejemplo: seg.rol_permiso'),
  p('Esta tabla dice qué permisos tiene cada rol. Solo guarda dos números: **rol_id** es el id de un rol de la tabla seg.rol, y **permiso_id** es el id de un permiso de la tabla seg.permiso. Con los datos iniciales:'),
  tablaDic(['seg.rol', '', 'seg.permiso', ''], [
    ['id 2', 'Gerencia', 'id 13', 'aprobacion.final'],
    ['id 8', 'Compras / Logística', 'id 22', 'compras.atender'],
  ], [1300, 3519, 1300, 3519], []),
  espacio(80),
  tablaDic(['rol_id', 'permiso_id', 'Se lee así'], [
    ['2', '13', 'Gerencia puede dar la aprobación final.'],
    ['8', '22', 'Compras / Logística puede atender los pedidos de Marketing.'],
  ], [1300, 1300, 7038], []),
  espacio(80),
  p('Por eso en el diccionario rol_id aparece como **FK** que se relaciona con **seg.rol**, y permiso_id como **FK** que se relaciona con **seg.permiso**. Además, las dos columnas juntas forman la **PK**: un rol no puede tener el mismo permiso dos veces. Para dar un permiso a un rol se agrega una fila; para quitarlo, se elimina esa fila (y queda en la auditoría).'),
);
let nEsq = 0;
for (const e of BD.esquemas.filter(e => e.esquema !== 'rep')) {
  nEsq++;
  c.push(h2(`5.${nEsq} Esquema ${e.esquema}`, nEsq > 1), p(e.descr + '.'));
  for (const t of tablasR.filter(t => t.esquema === e.esquema)) {
    c.push(
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: `${t.esquema}.${t.tabla}`, font: 'Consolas' })] }),
      p(t.descr ? t.descr.charAt(0).toUpperCase() + t.descr.slice(1) + '.' : '', { par: { keepNext: true } }),
      tablaDic(['Columna', 'Tipo', 'Obligatorio', 'Clave', 'Se relaciona con', 'Descripción'],
        t.columnas.filter(col => !COMUNES.includes(col.col)).map(col => [
          col.col, tipo(col.tipo), col.nulo ? 'No' : 'Sí',
          ['PK', 'FK', 'UQ'].filter(m => col.marcas.includes(m)).join(', '),
          col.fk ? col.fk.replace(/\.id$/, '') : '',
          col.descr ?? (col.col === 'id' ? 'Identificador interno' : ''),
        ]), [2100, 1100, 1050, 800, 1800, 2788], [0]),
    );
    const pks = t.columnas.filter(col => col.marcas.includes('PK')).map(col => col.col);
    if (pks.length > 1) c.push(new Paragraph({ spacing: { before: 80, after: 30 }, children: [
      new TextRun({ text: 'Llave primaria compuesta: ', bold: true, size: 18, color: '404040' }),
      new TextRun({ text: `la combinación de ${pks.join(' y ')} identifica cada fila y no se puede repetir.`, size: 18 })] }));
    const reglas = [...t.checks.map(regla), ...t.unicos.map(u => 'No se repite: ' + u.replace(/^UNIQUE /, ''))];
    const trg = t.triggers.filter(x => !['trg_auditoria', 'trg_sello'].includes(x.nombre));
    if (reglas.length) {
      c.push(new Paragraph({ spacing: { before: 80, after: 30 }, keepNext: true, children: [new TextRun({ text: 'Reglas', bold: true, size: 18, color: '404040' })] }));
      for (const r of reglas) c.push(vinietaChica(r));
    }
    if (trg.length) c.push(new Paragraph({ spacing: { before: 60, after: 30 }, children: [
      new TextRun({ text: 'Automático: ', bold: true, size: 18, color: '404040' }),
      new TextRun({ text: trg.map(x => `${x.nombre} (${x.funcion})`).join(', '), size: 17, font: 'Consolas' })] }));
    c.push(espacio(80));
  }
}

// ---------------- 6. Vistas ----------------
c.push(h1('6. Vistas para reportes', true),
  p('Las vistas no guardan datos: arman la información de varias tablas para los reportes y el control. Están en el esquema rep.'));
for (const v of vistas) {
  c.push(
    new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: `${v.esquema}.${v.tabla}`, font: 'Consolas' })] }),
    p(v.descr ? v.descr + '.' : '', { par: { keepNext: true } }),
    tablaDic(['Columna', 'Tipo'], v.columnas.map(col => [col.col, tipo(col.tipo)]), [4819, 4819], [0]),
    espacio(80),
  );
}

// ---------------- 7. Datos iniciales ----------------
const S = BD.semilla;
c.push(
  h1('7. Datos iniciales', true),
  p(`El archivo 02_datos_iniciales.sql carga lo necesario para empezar. Todo se puede cambiar después desde el sistema, sin programar.`),
  h2('7.1 Roles'),
  p(`Hay ${S.roles.length} roles y ${S.permisos} permisos. Cada rol agrupa los permisos que necesita.`),
  tablaDic(['Rol', 'Descripción', 'Permisos'], S.roles.map(r => [r.nombre, r.descripcion, String(r.permisos)]), [2600, 5838, 1200], []),
  h2('7.2 Flujos de trabajo'),
  tablaDic(['Flujo', 'Tipos de pieza', 'Etapas'], S.plantillas.map(x => [x.nombre, x.grupos, x.etapas]), [2400, 2000, 5238], []),
  h2('7.3 Tipos de pieza'),
  tablaDic(['Grupo', 'Piezas'], S.tipos_pieza.map(x => [x.grupo, x.piezas]), [2000, 7638], []),
  h2('7.4 Otros catálogos'),
  tablaDic(['Catálogo', 'Valores'], [
    ['Áreas', S.areas.map(a => a.padre ? `${a.nombre} (${a.padre})` : a.nombre).join(', ')],
    ['Sedes', S.sedes.map(s => `${s.nombre} (${s.tipo})`).join(', ')],
    ['Tipos de actividad', S.tipos_actividad.map(x => x.nombre).join(', ')],
    ['Canales de publicación', S.canales.map(x => x.nombre).join(', ')],
  ], [2400, 7238], []),
  h2('7.5 Parámetros'),
  tablaDic(['Parámetro', 'Valor', 'Para qué'], S.parametros.map(x => [x.clave, x.valor.replace(/"/g, '').replace(/[{}\[\]]/g, m => m), x.descripcion]), [2900, 2600, 4138], [0, 1]),
);

// ---------------- documento ----------------
const numeracion = ref => ({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] });
const doc = new Document({
  creator: 'Área de TI - Limablue',
  title: 'Sistema de Gestión de Marketing - Documentación de la base de datos',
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
        run: { font: FUENTE, size: 21, bold: true, color: '1F4E79' },
        paragraph: { spacing: { before: 200, after: 60 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: 'vinietas', levels: [
      { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } },
    ] },
  ] },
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
          new TextRun({ text: '\tSistema de Gestión de Marketing · Base de datos', size: 17, color: GRIS }),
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
