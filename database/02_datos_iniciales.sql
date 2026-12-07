-- =====================================================================
--  DATOS INICIALES (catálogos, roles, permisos, flujos)
--  Ejecutar después de 01_esquema.sql. No crea personas ni usuarios:
--  eso se hace desde la app (o con un script aparte que no se versiona).
-- =====================================================================

-- ---------------- Parámetros ----------------
insert into cfg.parametro (clave, valor, descripcion) values
 ('ticket.requiere_aprobacion', 'true',                        'Los tickets nuevos pasan por aprobación antes de producirse'),
 ('ticket.roles_aprobadores',   '["gerencia","coordinador"]',  'Roles que pueden aprobar tickets (cualquiera de ellos basta, para no trabar el flujo)'),
 ('trabajo.dias_alerta_atraso', '2',                           'Días antes de la fecha compromiso para avisar'),
 ('archivo.tamano_max_mb',      '8192',                        'Tamaño máximo por archivo subido'),
 ('archivo.patron_carpeta',     '"{anio}/{area}/{codigo}_{slug}/{etapa}/v{version}"', 'Estructura de carpetas en la NAS'),
 ('sesion.horas',               '12',                          'Duración de la sesión normal'),
 ('sesion.horas_gerencia',      '720',                         'Duración de la sesión en el celular de Gerencia (30 días, revocable)'),
 ('dam.proxy_video',            '{"alto":720,"formato":"mp4"}','Copia liviana para ver videos en el celular');

-- ---------------- Áreas ----------------
insert into cat.area (codigo, nombre, es_marketing, orden) values ('MKT', 'Marketing', true, 1);
insert into cat.area (codigo, nombre, area_padre_id, es_marketing, orden)
select v.codigo, v.nombre, (select id from cat.area where codigo = 'MKT'), true, v.orden
  from (values ('MKT_DIS','Diseño gráfico',2), ('MKT_AV','Producción audiovisual',3)) as v(codigo, nombre, orden);
insert into cat.area (codigo, nombre, orden) values
 ('GER','Gerencia',10), ('REC','Recepción',11), ('TI','Tecnologías de la información',12),
 ('INN','Innovación',13), ('CONT','Contabilidad',14), ('CC','Contact Center',15),
 ('IO','Ingeniería ortopédica',16), ('RRHH','Recursos humanos',17), ('TES','Tesorería',18),
 ('COMP','Compras',19);

-- ---------------- Sedes ----------------
insert into cat.sede (codigo, nombre, tipo) values
 ('PZS','Paz Soldán','atencion'), ('ONE','ONE','atencion'), ('SMG','San Miguel','atencion'),
 ('LIN','Lince','atencion'), ('LOL','Los Olivos','atencion'),
 ('SUR','Surquillo','taller'), ('CEJA','CEJA','administrativa');

-- ---------------- Tipos de pieza ----------------
insert into cat.tipo_pieza (area_id, grupo, codigo, nombre, extensiones_sugeridas, orden)
select (select id from cat.area where codigo = v.area), v.grupo, v.codigo, v.nombre, v.ext, v.orden
  from (values
   ('MKT_DIS','impreso','PANEL','Panel','{ai,pdf}'::text[],1),
   ('MKT_DIS','impreso','VINIL','Vinil','{ai,pdf}',2),
   ('MKT_DIS','impreso','FLYER','Flyer','{ai,pdf,jpg}',3),
   ('MKT_DIS','impreso','BROCHURE','Brochure','{ai,pdf}',4),
   ('MKT_DIS','impreso','ETIQUETA','Etiqueta','{ai,pdf}',5),
   ('MKT_DIS','impreso','AFICHE','Afiche','{ai,pdf}',6),
   ('MKT_DIS','digital','POST','Post para redes','{psd,jpg,png}',10),
   ('MKT_DIS','digital','HISTORIA','Historia (imagen)','{psd,jpg,png}',11),
   ('MKT_DIS','digital','PORTADA','Portada','{psd,jpg,png}',12),
   ('MKT_DIS','digital','BANNER','Banner digital','{psd,jpg,png}',13),
   ('MKT_DIS','presentacion','PRESENTACION','Presentación','{pdf,pptx}',20),
   ('MKT_DIS','formato_area','MEMBRETADA','Hoja membretada','{docx,pdf}',30),
   ('MKT_DIS','formato_area','CONTRATO','Contrato (plantilla)','{docx,pdf}',31),
   ('MKT_DIS','formato_area','CONSENTIMIENTO','Consentimiento (plantilla)','{docx,pdf}',32),
   ('MKT_DIS','formato_area','RECETA','Receta (plantilla)','{docx,pdf}',33),
   ('MKT_DIS','formato_area','DESCANSO_MED','Descanso médico (plantilla)','{docx,pdf}',34),
   ('MKT_DIS','formato_area','MEMBRESIA','Membresía','{docx,pdf}',35),
   ('MKT_DIS','formato_area','FORMATO_XLSX','Formato en Excel','{xlsx}',36),
   ('MKT_AV','video','REEL','Reel / TikTok','{mp4}',50),
   ('MKT_AV','video','HISTORIA_VIDEO','Historia (video)','{mp4}',51),
   ('MKT_AV','video','VIDEO_INST','Video institucional','{mp4}',52),
   ('MKT_AV','video','SPOT','Spot publicitario','{mp4}',53),
   ('MKT_AV','video','COBERTURA','Cobertura de evento','{mp4}',54),
   ('MKT_AV','video','CAPSULA','Cápsula educativa','{mp4}',55)
  ) as v(area, grupo, codigo, nombre, ext, orden);

-- ---------------- Canales ----------------
insert into cat.canal (codigo, nombre, tipo) values
 ('TIKTOK','TikTok','red_social'), ('INSTAGRAM','Instagram','red_social'), ('FACEBOOK','Facebook','red_social'),
 ('YOUTUBE','YouTube','red_social'), ('WEB','Página web','web'), ('WHATSAPP','WhatsApp','mensajeria'),
 ('PANTALLA','Pantallas en sede','pantalla'), ('IMPRESO','Material impreso','impreso'), ('INTERNO','Uso interno de áreas','otro');

-- ---------------- Tipos de actividad ----------------
insert into cat.tipo_actividad (codigo, nombre, area_id, requiere_lugar, color) values
 ('REUNION','Reunión', null, false, '#6B7280'),
 ('EVENTO','Evento', null, true, '#D97706'),
 ('GRABACION','Grabación', (select id from cat.area where codigo='MKT_AV'), true, '#DC2626'),
 ('MATERIAL','Descarga y orden de material', (select id from cat.area where codigo='MKT_AV'), false, '#7C3AED'),
 ('APOYO','Apoyo (modelo o grabación)', null, false, '#0891B2'),
 ('GESTION_PROV','Gestión con proveedores', (select id from cat.area where codigo='MKT_DIS'), false, '#059669'),
 ('OTRO','Otro', null, false, '#9CA3AF');

-- ---------------- Motivos ----------------
insert into cat.motivo (tipo, nombre) values
 ('correccion','Cambio de contenido o texto'), ('correccion','Ajuste visual o de edición'),
 ('correccion','Error ortográfico o de datos'), ('correccion','Cambio pedido por el solicitante'),
 ('rechazo','No cumple el objetivo'), ('rechazo','Fuera de la línea de marca'), ('rechazo','Cambio de enfoque'),
 ('descarte','Cancelado por el solicitante'), ('descarte','Reemplazado por otra pieza'),
 ('descarte','Fuera de fecha'), ('descarte','Decisión de Gerencia');

-- ---------------- Tipos de requerimiento a Compras ----------------
insert into cat.tipo_requerimiento (codigo, nombre, descripcion) values
 ('COMPRA','Compra a proveedor','Artículos o servicios que Compras adquiere'),
 ('AJUSTE_PRECIO','Ajuste de precio','Negociación de precio con un proveedor'),
 ('TRASLADO','Traslado de objetos','Mover objetos (ej. desde Surquillo a CEJA o a un evento)'),
 ('MOVILIDAD','Chofer / movilidad','Personal y vehículo para eventos o grabaciones'),
 ('IMPRESION','Envío a impresión','Entregar artes finales al proveedor de impresión'),
 ('ORDEN_SERVICIO','Orden de servicio','Apoyo en la creación de una OS');

-- ---------------- Almacén (NAS) ----------------
insert into dam.almacen (codigo, nombre, tipo, ruta_base) values
 ('NAS_MKT','NAS Marketing','nas_smb','\\192.168.0.100\mktg\Sistema'),
 ('NAS_BRUTO','NAS Marketing - material en bruto','nas_smb','\\192.168.0.100\mktg\Material_bruto');

-- ---------------- Permisos ----------------
insert into seg.permiso (codigo, modulo, descripcion) values
 ('ticket.ver','tickets','Ver tickets'),
 ('ticket.registrar','tickets','Registrar tickets verbales o internos'),
 ('ticket.aprobar','tickets','Aprobar o rechazar tickets'),
 ('ticket.asignar','tickets','Asignar tickets a una subárea o persona'),
 ('ticket.cerrar','tickets','Cerrar tickets'),
 ('trabajo.ver','trabajos','Ver trabajos del equipo (no confidenciales)'),
 ('trabajo.crear','trabajos','Crear trabajos'),
 ('trabajo.editar','trabajos','Editar trabajos y etapas propias o asignadas'),
 ('trabajo.reasignar','trabajos','Reasignar responsables'),
 ('trabajo.descartar','trabajos','Descartar trabajos'),
 ('confidencial.ver','trabajos','Ver tickets, trabajos y actividades confidenciales'),
 ('aprobacion.revision_interna','aprobaciones','Aprobar en revisión interna'),
 ('aprobacion.final','aprobaciones','Aprobar en el nivel final (Gerencia)'),
 ('aprobacion.registrar_tercero','aprobaciones','Registrar la decisión de un aprobador en su nombre'),
 ('archivo.subir','archivos','Subir archivos'),
 ('archivo.eliminar','archivos','Enviar archivos a la papelera'),
 ('archivo.descargar_original','archivos','Descargar archivos originales'),
 ('actividad.registrar','actividades','Registrar actividades y horas'),
 ('grilla.gestionar','planificacion','Gestionar grilla de contenidos y campañas'),
 ('publicacion.registrar','planificacion','Registrar publicaciones'),
 ('compras.solicitar','compras','Crear requerimientos a Compras'),
 ('compras.atender','compras','Atender requerimientos (Compras)'),
 ('directorio.ver','directorio','Ver proveedores y talentos'),
 ('directorio.gestionar','directorio','Crear y editar proveedores y talentos'),
 ('talento.ver_sensible','directorio','Ver documento y teléfono de talentos'),
 ('reporte.ver','reportes','Ver reportes'),
 ('catalogo.gestionar','administracion','Editar catálogos y plantillas de flujo'),
 ('usuario.gestionar','administracion','Gestionar usuarios, roles y delegaciones'),
 ('auditoria.ver','administracion','Consultar la auditoría');

-- ---------------- Roles ----------------
insert into seg.rol (codigo, nombre, descripcion, es_sistema) values
 ('admin_ti','Administrador TI','Acceso total y administración técnica', true),
 ('gerencia','Gerencia','Aprobación final de piezas y tickets; ve todo', true),
 ('coordinador','Coordinación de Marketing','Aprueba tickets y puede aprobar en lugar de Gerencia. Asignable temporalmente', true),
 ('lider_av','Líder audiovisual','Revisión interna de Audiovisual y supervisión de practicantes', true),
 ('disenador','Diseño gráfico','Producción de piezas gráficas y requerimientos a Compras', true),
 ('realizador','Realizador audiovisual','Producción audiovisual', true),
 ('practicante','Practicante','Producción con visibilidad del equipo (sin confidenciales)', true),
 ('compras','Compras / Logística','Atiende requerimientos de Marketing', true),
 ('controller','Controller','Solo lectura de todo, reportes y auditoría', true);

insert into seg.rol_permiso (rol_id, permiso_id)
select r.id, p.id
  from seg.rol r cross join seg.permiso p
 where (r.codigo = 'admin_ti')
    or (r.codigo = 'gerencia' and p.codigo in (
          'ticket.ver','ticket.aprobar','ticket.asignar','ticket.cerrar','trabajo.ver','trabajo.descartar','trabajo.reasignar',
          'confidencial.ver','aprobacion.revision_interna','aprobacion.final','archivo.descargar_original',
          'directorio.ver','talento.ver_sensible','reporte.ver'))
    or (r.codigo = 'coordinador' and p.codigo in (
          'ticket.ver','ticket.registrar','ticket.aprobar','ticket.asignar','ticket.cerrar',
          'trabajo.ver','trabajo.crear','trabajo.editar','trabajo.reasignar','trabajo.descartar','confidencial.ver',
          'aprobacion.revision_interna','aprobacion.final','aprobacion.registrar_tercero',
          'archivo.subir','archivo.eliminar','archivo.descargar_original','actividad.registrar',
          'grilla.gestionar','publicacion.registrar','compras.solicitar',
          'directorio.ver','directorio.gestionar','talento.ver_sensible','reporte.ver','catalogo.gestionar'))
    or (r.codigo = 'lider_av' and p.codigo in (
          'ticket.ver','ticket.registrar','ticket.cerrar','trabajo.ver','trabajo.crear','trabajo.editar','trabajo.reasignar',
          'trabajo.descartar','confidencial.ver','aprobacion.revision_interna','aprobacion.registrar_tercero',
          'archivo.subir','archivo.eliminar','archivo.descargar_original','actividad.registrar',
          'grilla.gestionar','publicacion.registrar','compras.solicitar',
          'directorio.ver','directorio.gestionar','talento.ver_sensible','reporte.ver'))
    or (r.codigo in ('disenador','realizador') and p.codigo in (
          'ticket.ver','ticket.registrar','ticket.cerrar','trabajo.ver','trabajo.crear','trabajo.editar',
          'aprobacion.registrar_tercero','archivo.subir','archivo.descargar_original','actividad.registrar',
          'grilla.gestionar','publicacion.registrar','compras.solicitar','directorio.ver','directorio.gestionar'))
    or (r.codigo = 'practicante' and p.codigo in (
          'ticket.ver','trabajo.ver','trabajo.crear','trabajo.editar','archivo.subir','archivo.descargar_original',
          'actividad.registrar','publicacion.registrar','directorio.ver'))
    or (r.codigo = 'compras' and p.codigo in (
          'compras.atender','directorio.ver','directorio.gestionar','archivo.descargar_original'))
    or (r.codigo = 'controller' and p.codigo in (
          'ticket.ver','trabajo.ver','confidencial.ver','directorio.ver','reporte.ver','auditoria.ver'));

-- ---------------- Plantillas de flujo ----------------
-- Audiovisual: un solo flujo, todas sus etapas son obligatorias.
-- Diseño gráfico: flujo propio, separado de Audiovisual, con tres variantes según lo que se entrega.
insert into flujo.plantilla (codigo, nombre, area_id, grupos_pieza, descripcion) values
 ('AV_PIEZA','Pieza audiovisual', (select id from cat.area where codigo='MKT_AV'), '{video}',
  'Guion -> Preproducción -> Grabación -> Material -> Edición -> Publicación'),
 ('DIS_DIGITAL','Pieza gráfica digital', (select id from cat.area where codigo='MKT_DIS'), '{digital,presentacion}',
  'Diseño (validación del solicitante) -> Publicación o entrega del archivo'),
 ('DIS_IMPRESO','Pieza gráfica impresa', (select id from cat.area where codigo='MKT_DIS'), '{impreso}',
  'Diseño (validación del solicitante) -> Impresión (pedido a Compras) -> Entrega o instalación'),
 ('DIS_FORMATO','Formato para áreas', (select id from cat.area where codigo='MKT_DIS'), '{formato_area}',
  'Diseño (validación del área) -> Entrega de editables al área');

insert into flujo.plantilla_etapa (plantilla_id, orden, codigo, nombre, tipo, requiere_archivo, permite_texto, opcional)
select (select id from flujo.plantilla where codigo = v.plantilla), v.orden, v.codigo, v.nombre, v.tipo, v.req_arch, v.texto, v.opcional
  from (values
   ('AV_PIEZA',   1, 'GUION',         'Guion',                 'produccion',  false, true,  false),
   ('AV_PIEZA',   2, 'PREPRODUCCION', 'Preproducción',         'produccion',  false, true,  false),
   ('AV_PIEZA',   3, 'GRABACION',     'Grabación',             'registro',    false, false, false),
   ('AV_PIEZA',   4, 'MATERIAL',      'Material',              'registro',    false, false, false),
   ('AV_PIEZA',   5, 'EDICION',       'Edición',               'produccion',  true,  false, false),
   ('AV_PIEZA',   6, 'PUBLICACION',   'Publicación',           'publicacion', false, false, false),
   ('DIS_DIGITAL',1, 'DISENO',        'Diseño',                'produccion',  true,  false, false),
   ('DIS_DIGITAL',2, 'PUBLICACION',   'Publicación / entrega', 'publicacion', false, false, false),
   ('DIS_IMPRESO',1, 'DISENO',        'Diseño',                'produccion',  true,  false, false),
   ('DIS_IMPRESO',2, 'IMPRESION',     'Impresión',             'registro',    false, false, false),
   ('DIS_IMPRESO',3, 'INSTALACION',   'Entrega / instalación', 'publicacion', false, false, false),
   ('DIS_FORMATO',1, 'DISENO',        'Diseño',                'produccion',  true,  false, false),
   ('DIS_FORMATO',2, 'ENTREGA',       'Entrega al área',       'publicacion', false, false, false)
  ) as v(plantilla, orden, codigo, nombre, tipo, req_arch, texto, opcional);

-- Niveles de aprobación
--  Guion:   Gerencia (o coordinación), registrable por terceros
--  Edición: 1) revisión interna por líder AV (puede ser su propio trabajo)
--           2) Gerencia (o coordinación), registrable por terceros, nunca el autor
--  Diseño (los tres flujos de Diseño gráfico): validación del solicitante, registrable por Diseño
insert into flujo.plantilla_nivel
  (plantilla_etapa_id, nivel, nombre, tipo_aprobador, rol_aprobador_id, rol_alterno_id, permite_autoaprobacion, permite_registro_tercero)
select pe.id, v.nivel, v.nombre, v.tipo,
       (select id from seg.rol where codigo = v.rol),
       (select id from seg.rol where codigo = v.alterno),
       v.auto, v.tercero
  from (values
   ('AV_PIEZA','GUION',   1, 'Aprobación Gerencia',        'rol',         'gerencia', 'coordinador', false, true),
   ('AV_PIEZA','EDICION', 1, 'Revisión interna',           'rol',         'lider_av', 'coordinador', true,  true),
   ('AV_PIEZA','EDICION', 2, 'Aprobación Gerencia',        'rol',         'gerencia', 'coordinador', false, true),
   ('DIS_DIGITAL','DISENO',1,'Validación del solicitante', 'solicitante', null,       'coordinador', false, true),
   ('DIS_IMPRESO','DISENO',1,'Validación del solicitante', 'solicitante', null,       'coordinador', false, true),
   ('DIS_FORMATO','DISENO',1,'Validación del área',        'solicitante', null,       'coordinador', false, true)
  ) as v(plantilla, etapa, nivel, nombre, tipo, rol, alterno, auto, tercero)
  join flujo.plantilla p on p.codigo = v.plantilla
  join flujo.plantilla_etapa pe on pe.plantilla_id = p.id and pe.codigo = v.etapa;
