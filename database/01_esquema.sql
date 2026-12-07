-- =====================================================================
--  SISTEMA DE MARKETING LIMABLUE  -  MODELO DE DATOS v1 (borrador)
--  Motor: PostgreSQL 16+
--  Fecha: 30-nov-2026
--
--  Convenciones
--   - Nombres en español, snake_case, sin tildes.
--   - PK: id bigint identity. Códigos legibles (TK-2026-00001) aparte.
--   - Estados del flujo: text + CHECK (los cambia el código).
--     Listas que el negocio edita: tablas de catálogo (esquema cat).
--   - Toda tabla de negocio lleva creado_en/por y actualizado_en/por.
--   - La auditoría es automática por trigger (esquema aud). La app debe
--     ejecutar al inicio de cada transacción:
--         SET LOCAL app.usuario_id = '<id usuario>';
--         SET LOCAL app.ip         = '<ip cliente>';
--         SET LOCAL app.motivo     = '<motivo opcional>';
--
--  Esquemas
--   aud     auditoría y funciones comunes
--   cfg     parámetros y correlativos
--   seg     personas, usuarios, roles, permisos, sesiones
--   cat     catálogos editables
--   tic     tickets (solicitudes de otras áreas)
--   flujo   trabajos, etapas, versiones, aprobaciones, comentarios
--   ops     actividades (grabaciones, reuniones, eventos, horas)
--   dam     archivos en la NAS, etiquetas, licencias
--   pub     campañas, grilla de contenido, publicaciones
--   compras requerimientos a Compras/Logística
--   dir     directorio: proveedores y talentos
--   notif   notificaciones y suscripciones push
--   rep     vistas de reportes
-- =====================================================================

create schema if not exists aud;
create schema if not exists cfg;
create schema if not exists seg;
create schema if not exists cat;
create schema if not exists tic;
create schema if not exists flujo;
create schema if not exists ops;
create schema if not exists dam;
create schema if not exists pub;
create schema if not exists compras;
create schema if not exists dir;
create schema if not exists notif;
create schema if not exists rep;

comment on schema aud     is 'Auditoría de cambios, eventos de seguridad y funciones comunes';
comment on schema cfg     is 'Parámetros del sistema y correlativos de códigos';
comment on schema seg     is 'Seguridad: personas, usuarios, roles, permisos, delegaciones y sesiones';
comment on schema cat     is 'Catálogos editables por el negocio sin tocar código';
comment on schema tic     is 'Tickets: solicitudes de otras áreas a Marketing';
comment on schema flujo   is 'Trabajos, etapas, versiones, aprobaciones, comentarios e historial de estados';
comment on schema ops     is 'Actividades con horas: grabaciones, reuniones, eventos, apoyo';
comment on schema dam     is 'Gestión de archivos (DAM) sobre la NAS';
comment on schema pub     is 'Campañas, grilla de contenidos y registro de publicaciones';
comment on schema compras is 'Requerimientos de Marketing a Compras/Logística';
comment on schema dir     is 'Directorio de proveedores y talentos';
comment on schema notif   is 'Notificaciones internas, push y preferencias';
comment on schema rep     is 'Vistas para reportes e indicadores';

-- ---------------------------------------------------------------------
-- Funciones de contexto (quién y desde dónde)
-- ---------------------------------------------------------------------
create or replace function aud.usuario_actual() returns bigint
language sql stable as $$
  select nullif(current_setting('app.usuario_id', true), '')::bigint
$$;
comment on function aud.usuario_actual() is 'Id del usuario de la sesión de la app (SET LOCAL app.usuario_id)';

create or replace function aud.ip_actual() returns inet
language sql stable as $$
  select nullif(current_setting('app.ip', true), '')::inet
$$;
comment on function aud.ip_actual() is 'IP del cliente informada por la app (SET LOCAL app.ip)';

-- =====================================================================
-- CFG
-- =====================================================================
create table cfg.parametro (
  clave           text primary key,
  valor           jsonb not null,
  descripcion     text not null,
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint default aud.usuario_actual()
);
comment on table  cfg.parametro is 'Parámetros configurables del sistema (reglas que cambian sin desplegar código)';
comment on column cfg.parametro.clave is 'Nombre del parámetro, ej. ticket.requiere_aprobacion';
comment on column cfg.parametro.valor is 'Valor en JSON (número, texto, lista u objeto)';
comment on column cfg.parametro.descripcion is 'Qué controla el parámetro';
comment on column cfg.parametro.actualizado_en is 'Última modificación';
comment on column cfg.parametro.actualizado_por is 'Usuario que lo modificó';

create table cfg.correlativo (
  prefijo text not null,
  anio    smallint not null,
  ultimo  integer not null default 0 check (ultimo >= 0),
  primary key (prefijo, anio)
);
comment on table  cfg.correlativo is 'Último número usado por prefijo y año para códigos legibles';
comment on column cfg.correlativo.prefijo is 'TK = ticket, TR = trabajo, RQ = requerimiento a Compras';
comment on column cfg.correlativo.anio is 'Año del correlativo (se reinicia cada año)';
comment on column cfg.correlativo.ultimo is 'Último número entregado';

create or replace function cfg.siguiente_codigo(p_prefijo text) returns text
language plpgsql as $$
declare v_codigo text;
begin
  insert into cfg.correlativo as c (prefijo, anio, ultimo)
  values (p_prefijo, extract(year from now())::smallint, 1)
  on conflict (prefijo, anio) do update set ultimo = c.ultimo + 1
  returning c.prefijo || '-' || c.anio || '-' || lpad(c.ultimo::text, 5, '0') into v_codigo;
  return v_codigo;
end $$;
comment on function cfg.siguiente_codigo(text) is 'Devuelve el siguiente código, ej. TK-2026-00001 (seguro ante concurrencia)';

-- =====================================================================
-- CAT (parte 1: áreas y sedes, necesarias para seg.persona)
-- =====================================================================
create table cat.area (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  area_padre_id   bigint references cat.area(id),
  es_marketing    boolean not null default false,
  activo          boolean not null default true,
  orden           smallint not null default 0,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint
);
comment on table  cat.area is 'Áreas de la empresa. Marketing tiene subáreas (Diseño gráfico, Producción audiovisual)';
comment on column cat.area.codigo is 'Código corto único, ej. MKT_DIS';
comment on column cat.area.nombre is 'Nombre visible';
comment on column cat.area.area_padre_id is 'Área contenedora (Diseño -> Marketing)';
comment on column cat.area.es_marketing is 'true si es Marketing o una de sus subáreas (atiende trabajos)';
comment on column cat.area.activo is 'false = ya no se ofrece en formularios; se conserva para el historial';
comment on column cat.area.orden is 'Orden en listas';

create table cat.sede (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  tipo            text not null check (tipo in ('atencion','taller','administrativa')),
  direccion       text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint
);
comment on table  cat.sede is 'Sedes de Limablue: 5 de atención, Surquillo (taller) y CEJA (administrativa)';
comment on column cat.sede.codigo is 'Código corto, ej. LIN';
comment on column cat.sede.tipo is 'atencion | taller | administrativa';
comment on column cat.sede.direccion is 'Dirección física';
comment on column cat.sede.activo is 'false = sede cerrada; se conserva para el historial';

-- =====================================================================
-- SEG
-- =====================================================================
create table seg.persona (
  id              bigint generated always as identity primary key,
  nombres         text not null,
  apellidos       text not null default '',
  correo          text,
  telefono        text,
  area_id         bigint references cat.area(id),
  sede_id         bigint references cat.sede(id),
  cargo           text,
  es_externo      boolean not null default false,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint
);
create unique index ux_persona_correo on seg.persona (lower(correo)) where correo is not null;
comment on table  seg.persona is 'Personas conocidas por el sistema: equipo, aprobadores, solicitantes frecuentes. Puede no tener usuario (ej. Henry)';
comment on column seg.persona.nombres is 'Nombres';
comment on column seg.persona.apellidos is 'Apellidos';
comment on column seg.persona.correo is 'Correo corporativo (único, sin distinguir mayúsculas)';
comment on column seg.persona.telefono is 'Teléfono o anexo';
comment on column seg.persona.area_id is 'Área a la que pertenece';
comment on column seg.persona.sede_id is 'Sede donde trabaja habitualmente';
comment on column seg.persona.cargo is 'Cargo descriptivo (texto libre). Los permisos NO dependen de esto sino de los roles';
comment on column seg.persona.es_externo is 'true para personas fuera de la empresa';
comment on column seg.persona.activo is 'false = ya no está en la empresa; se conserva para el historial';

create table seg.usuario (
  id                       bigint generated always as identity primary key,
  persona_id               bigint not null unique references seg.persona(id),
  usuario                  text not null,
  hash_contrasena          text not null,
  debe_cambiar_contrasena  boolean not null default true,
  mfa_secreto              text,
  intentos_fallidos        smallint not null default 0,
  bloqueado_hasta          timestamptz,
  ultimo_acceso_en         timestamptz,
  activo                   boolean not null default true,
  creado_en                timestamptz not null default now(),
  creado_por               bigint default aud.usuario_actual(),
  actualizado_en           timestamptz not null default now(),
  actualizado_por          bigint
);
create unique index ux_usuario_usuario on seg.usuario (lower(usuario));
comment on table  seg.usuario is 'Cuenta de acceso: una por persona (no por cargo)';
comment on column seg.usuario.persona_id is 'Persona dueña de la cuenta';
comment on column seg.usuario.usuario is 'Nombre de inicio de sesión (único)';
comment on column seg.usuario.hash_contrasena is 'Hash bcrypt (costo 12, incluye sal). Nunca la contraseña. Se excluye de la auditoría';
comment on column seg.usuario.debe_cambiar_contrasena is 'Obliga a cambiarla en el próximo ingreso';
comment on column seg.usuario.mfa_secreto is 'Secreto TOTP cifrado por la app (2FA opcional). Se excluye de la auditoría';
comment on column seg.usuario.intentos_fallidos is 'Intentos fallidos seguidos (se reinicia al entrar)';
comment on column seg.usuario.bloqueado_hasta is 'Bloqueo temporal por intentos fallidos';
comment on column seg.usuario.ultimo_acceso_en is 'Último ingreso exitoso';
comment on column seg.usuario.activo is 'false = no puede ingresar';

-- FKs de autoría (se agregan ahora que existe seg.usuario)
alter table cfg.parametro add foreign key (actualizado_por) references seg.usuario(id);
alter table cat.area    add foreign key (creado_por) references seg.usuario(id), add foreign key (actualizado_por) references seg.usuario(id);
alter table cat.sede    add foreign key (creado_por) references seg.usuario(id), add foreign key (actualizado_por) references seg.usuario(id);
alter table seg.persona add foreign key (creado_por) references seg.usuario(id), add foreign key (actualizado_por) references seg.usuario(id);
alter table seg.usuario add foreign key (creado_por) references seg.usuario(id), add foreign key (actualizado_por) references seg.usuario(id);

create table seg.rol (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  descripcion     text,
  es_sistema      boolean not null default false,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  seg.rol is 'Roles (gerencia, coordinador, líder audiovisual, diseñador, practicante, compras, controller, admin TI)';
comment on column seg.rol.codigo is 'Código usado por la app y las reglas de aprobación';
comment on column seg.rol.nombre is 'Nombre visible';
comment on column seg.rol.descripcion is 'Para qué sirve el rol';
comment on column seg.rol.es_sistema is 'true = no se puede eliminar desde la interfaz';
comment on column seg.rol.activo is 'false = no se puede asignar';

create table seg.permiso (
  id          bigint generated always as identity primary key,
  codigo      text not null unique,
  modulo      text not null,
  descripcion text not null
);
comment on table  seg.permiso is 'Acciones que el sistema controla, ej. aprobacion.final';
comment on column seg.permiso.codigo is 'modulo.accion';
comment on column seg.permiso.modulo is 'Módulo al que pertenece';
comment on column seg.permiso.descripcion is 'Qué permite hacer';

create table seg.rol_permiso (
  rol_id     bigint not null references seg.rol(id) on delete cascade,
  permiso_id bigint not null references seg.permiso(id) on delete cascade,
  primary key (rol_id, permiso_id)
);
comment on table  seg.rol_permiso is 'Permisos que otorga cada rol';
comment on column seg.rol_permiso.rol_id is 'Rol';
comment on column seg.rol_permiso.permiso_id is 'Permiso otorgado';

create table seg.usuario_rol (
  id              bigint generated always as identity primary key,
  usuario_id      bigint not null references seg.usuario(id),
  rol_id          bigint not null references seg.rol(id),
  area_id         bigint references cat.area(id),
  vigente_desde   date not null default current_date,
  vigente_hasta   date,
  motivo          text,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde)
);
create index ix_usuario_rol_usuario on seg.usuario_rol (usuario_id);
comment on table  seg.usuario_rol is 'Asignación de roles a usuarios con vigencia. Permite un coordinador temporal y reasignar sin perder historial';
comment on column seg.usuario_rol.usuario_id is 'Usuario';
comment on column seg.usuario_rol.rol_id is 'Rol asignado';
comment on column seg.usuario_rol.area_id is 'Si se llena, el rol aplica solo a esa área (ej. líder solo de Audiovisual)';
comment on column seg.usuario_rol.vigente_desde is 'Desde cuándo rige';
comment on column seg.usuario_rol.vigente_hasta is 'Hasta cuándo rige (null = indefinido). Para retirar un rol se cierra la fecha, no se borra';
comment on column seg.usuario_rol.motivo is 'Ej. "Coordinación temporal mientras se contrata coordinador"';

create table seg.delegacion (
  id                  bigint generated always as identity primary key,
  titular_persona_id  bigint not null references seg.persona(id),
  delegado_persona_id bigint not null references seg.persona(id),
  alcance             text not null default 'todo' check (alcance in ('todo','tickets','piezas')),
  vigente_desde       date not null default current_date,
  vigente_hasta       date,
  motivo              text,
  activo              boolean not null default true,
  creado_en           timestamptz not null default now(),
  creado_por          bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     bigint references seg.usuario(id),
  check (titular_persona_id <> delegado_persona_id),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde)
);
comment on table  seg.delegacion is 'Un aprobador (ej. Gerencia) autoriza a otra persona a aprobar en su lugar por un periodo';
comment on column seg.delegacion.titular_persona_id is 'Quien delega (ej. Yasica)';
comment on column seg.delegacion.delegado_persona_id is 'Quien aprueba en su lugar';
comment on column seg.delegacion.alcance is 'todo | tickets | piezas';
comment on column seg.delegacion.vigente_desde is 'Inicio';
comment on column seg.delegacion.vigente_hasta is 'Fin (null = hasta revocar)';
comment on column seg.delegacion.motivo is 'Por qué se delega';
comment on column seg.delegacion.activo is 'false = revocada';

create table seg.sesion (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  bigint not null references seg.usuario(id),
  token_hash  text not null unique,
  creada_en   timestamptz not null default now(),
  expira_en   timestamptz not null,
  ultimo_uso  timestamptz not null default now(),
  ip          inet,
  agente      text,
  revocada_en timestamptz
);
create index ix_sesion_usuario on seg.sesion (usuario_id) where revocada_en is null;
comment on table  seg.sesion is 'Sesiones activas en servidor (se pueden revocar). No se audita fila a fila';
comment on column seg.sesion.usuario_id is 'Dueño de la sesión';
comment on column seg.sesion.token_hash is 'SHA-256 del token de la cookie (nunca el token)';
comment on column seg.sesion.creada_en is 'Inicio';
comment on column seg.sesion.expira_en is 'Vencimiento';
comment on column seg.sesion.ultimo_uso is 'Última petición';
comment on column seg.sesion.ip is 'IP de origen';
comment on column seg.sesion.agente is 'Navegador / dispositivo';
comment on column seg.sesion.revocada_en is 'Cierre de sesión o revocación';

-- =====================================================================
-- CAT (parte 2)
-- =====================================================================
create table cat.lugar (
  id              bigint generated always as identity primary key,
  nombre          text not null,
  direccion       text,
  distrito        text,
  sede_id         bigint references cat.sede(id),
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  cat.lugar is 'Lugares de grabación o eventos fuera de las sedes. Cualquiera del equipo los agrega';
comment on column cat.lugar.nombre is 'Nombre del lugar';
comment on column cat.lugar.direccion is 'Dirección';
comment on column cat.lugar.distrito is 'Distrito';
comment on column cat.lugar.sede_id is 'Si el lugar está dentro de una sede';
comment on column cat.lugar.activo is 'false = no se sugiere en formularios';

create table cat.tipo_pieza (
  id                    bigint generated always as identity primary key,
  area_id               bigint not null references cat.area(id),
  grupo                 text not null check (grupo in ('impreso','digital','presentacion','formato_area','video')),
  codigo                text not null unique,
  nombre                text not null,
  extensiones_sugeridas text[] not null default '{}',
  especificaciones      jsonb not null default '{}',
  activo                boolean not null default true,
  orden                 smallint not null default 0,
  creado_en             timestamptz not null default now(),
  creado_por            bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en        timestamptz not null default now(),
  actualizado_por       bigint references seg.usuario(id)
);
comment on table  cat.tipo_pieza is 'Qué se entrega: panel, flyer, post, reel, hoja membretada, etc.';
comment on column cat.tipo_pieza.area_id is 'Subárea que la produce (Diseño o Audiovisual)';
comment on column cat.tipo_pieza.grupo is 'impreso | digital | presentacion | formato_area | video';
comment on column cat.tipo_pieza.codigo is 'Código único';
comment on column cat.tipo_pieza.nombre is 'Nombre visible';
comment on column cat.tipo_pieza.extensiones_sugeridas is 'Extensiones habituales del entregable, ej. {ai,pdf}. Sugerencia, no restricción';
comment on column cat.tipo_pieza.especificaciones is 'Medidas o specs técnicas, ej. {"ancho":1080,"alto":1920}';
comment on column cat.tipo_pieza.activo is 'false = no se ofrece';
comment on column cat.tipo_pieza.orden is 'Orden en listas';

create table cat.canal (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  tipo            text not null check (tipo in ('red_social','web','mensajeria','impreso','pantalla','otro')),
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  cat.canal is 'Dónde se publica o entrega: TikTok, Instagram, Facebook, web, impreso, pantallas de sede';
comment on column cat.canal.codigo is 'Código único';
comment on column cat.canal.nombre is 'Nombre visible';
comment on column cat.canal.tipo is 'red_social | web | mensajeria | impreso | pantalla | otro';
comment on column cat.canal.activo is 'false = no se ofrece';

create table cat.tipo_actividad (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  area_id         bigint references cat.area(id),
  requiere_lugar  boolean not null default false,
  color           text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  cat.tipo_actividad is 'Tipos de actividad con horas: reunión, evento, grabación, descarga de material, apoyo, gestión con proveedores';
comment on column cat.tipo_actividad.codigo is 'Código único';
comment on column cat.tipo_actividad.nombre is 'Nombre visible';
comment on column cat.tipo_actividad.area_id is 'Subárea a la que aplica (null = todas)';
comment on column cat.tipo_actividad.requiere_lugar is 'Exige sede o lugar';
comment on column cat.tipo_actividad.color is 'Color en el calendario (hex)';
comment on column cat.tipo_actividad.activo is 'false = no se ofrece';

create table cat.motivo (
  id              bigint generated always as identity primary key,
  tipo            text not null check (tipo in ('correccion','rechazo','descarte')),
  nombre          text not null,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id),
  unique (tipo, nombre)
);
comment on table  cat.motivo is 'Motivos estándar de corrección, rechazo y descarte (para reportes). Siempre se puede añadir detalle libre';
comment on column cat.motivo.tipo is 'correccion | rechazo | descarte';
comment on column cat.motivo.nombre is 'Motivo';
comment on column cat.motivo.activo is 'false = no se ofrece';

create table cat.tipo_requerimiento (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  descripcion     text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  cat.tipo_requerimiento is 'Tipos de pedido a Compras/Logística: compra, ajuste de precio, traslado, movilidad, impresión, orden de servicio';
comment on column cat.tipo_requerimiento.codigo is 'Código único';
comment on column cat.tipo_requerimiento.nombre is 'Nombre visible';
comment on column cat.tipo_requerimiento.descripcion is 'Cuándo usarlo';
comment on column cat.tipo_requerimiento.activo is 'false = no se ofrece';

-- =====================================================================
-- DAM (archivos) - antes que flujo porque muchas tablas lo referencian
-- =====================================================================
create table dam.almacen (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  tipo            text not null check (tipo in ('nas_smb','disco_local')),
  ruta_base       text not null,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  dam.almacen is 'Dónde se guardan físicamente los archivos. Si cambia la NAS, se agrega otro almacén sin tocar los registros';
comment on column dam.almacen.codigo is 'Código, ej. NAS_MKT';
comment on column dam.almacen.nombre is 'Nombre visible';
comment on column dam.almacen.tipo is 'nas_smb | disco_local';
comment on column dam.almacen.ruta_base is 'Raíz, ej. \\192.168.0.100\mktg\Sistema o \\192.168.0.100\mktg\Material_bruto';
comment on column dam.almacen.activo is 'Almacén donde se escriben los archivos nuevos';

create table dam.archivo (
  id              bigint generated always as identity primary key,
  uuid            uuid not null unique default gen_random_uuid(),
  almacen_id      bigint not null references dam.almacen(id),
  ruta_relativa   text not null,
  nombre_original text not null,
  extension       text not null,
  mime            text,
  tamano_bytes    bigint not null check (tamano_bytes >= 0),
  hash_sha256     text,
  ancho_px        integer,
  alto_px         integer,
  duracion_seg    numeric(10,3),
  miniatura_ruta  text,
  proxy_ruta      text,
  estado          text not null default 'subiendo' check (estado in ('subiendo','procesando','disponible','error','eliminado')),
  metadatos       jsonb not null default '{}',
  eliminado_en    timestamptz,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id),
  unique (almacen_id, ruta_relativa)
);
create index ix_archivo_hash on dam.archivo (hash_sha256);
comment on table  dam.archivo is 'Registro de cada archivo guardado en la NAS. La BD guarda la ruta, nunca el binario';
comment on column dam.archivo.uuid is 'Identificador público usado en URLs de descarga/vista';
comment on column dam.archivo.almacen_id is 'Almacén (NAS) donde está';
comment on column dam.archivo.ruta_relativa is 'Ruta dentro del almacén, ej. 2026/AV/TR-2026-00042_reel-lince/5_EDICION/v2/TR-2026-00042_EDICION_v2_video.mp4';
comment on column dam.archivo.nombre_original is 'Nombre con el que se subió';
comment on column dam.archivo.extension is 'Extensión en minúsculas, ej. psd';
comment on column dam.archivo.mime is 'Tipo MIME detectado';
comment on column dam.archivo.tamano_bytes is 'Tamaño';
comment on column dam.archivo.hash_sha256 is 'Huella para detectar duplicados y verificar integridad';
comment on column dam.archivo.ancho_px is 'Ancho (imágenes y video)';
comment on column dam.archivo.alto_px is 'Alto (imágenes y video)';
comment on column dam.archivo.duracion_seg is 'Duración (audio y video)';
comment on column dam.archivo.miniatura_ruta is 'Miniatura generada para listas';
comment on column dam.archivo.proxy_ruta is 'Copia liviana (ej. MP4 720p) para ver en el celular';
comment on column dam.archivo.estado is 'subiendo | procesando | disponible | error | eliminado';
comment on column dam.archivo.metadatos is 'Metadatos técnicos extra (códec, perfil de color, páginas)';
comment on column dam.archivo.eliminado_en is 'Borrado lógico: el archivo físico pasa a papelera en la NAS';

create table dam.etiqueta (
  id        bigint generated always as identity primary key,
  nombre    text not null,
  tipo      text not null default 'libre' check (tipo in ('libre','tema','campana','sede','producto')),
  creado_en timestamptz not null default now(),
  creado_por bigint default aud.usuario_actual() references seg.usuario(id),
  unique (tipo, nombre)
);
comment on table  dam.etiqueta is 'Etiquetas para buscar archivos';
comment on column dam.etiqueta.nombre is 'Texto de la etiqueta';
comment on column dam.etiqueta.tipo is 'libre | tema | campana | sede | producto';

create table dam.archivo_etiqueta (
  archivo_id  bigint not null references dam.archivo(id) on delete cascade,
  etiqueta_id bigint not null references dam.etiqueta(id) on delete cascade,
  primary key (archivo_id, etiqueta_id)
);
create index ix_archivo_etiqueta_etiqueta on dam.archivo_etiqueta (etiqueta_id);
comment on table  dam.archivo_etiqueta is 'Etiquetas de cada archivo';
comment on column dam.archivo_etiqueta.archivo_id is 'Archivo';
comment on column dam.archivo_etiqueta.etiqueta_id is 'Etiqueta';

create table dam.licencia (
  id              bigint generated always as identity primary key,
  nombre          text not null,
  tipo            text not null check (tipo in ('musica','banco_imagenes','tipografia','software','otro')),
  proveedor       text,
  alcance         text,
  vence_en        date,
  contrato_archivo_id bigint references dam.archivo(id),
  notas           text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  dam.licencia is 'Licencias de uso (música, bancos de imágenes, tipografías) y su vencimiento';
comment on column dam.licencia.nombre is 'Nombre de la licencia';
comment on column dam.licencia.tipo is 'musica | banco_imagenes | tipografia | software | otro';
comment on column dam.licencia.proveedor is 'Proveedor de la licencia';
comment on column dam.licencia.alcance is 'Dónde se puede usar (redes, TV, impreso)';
comment on column dam.licencia.vence_en is 'Fecha de vencimiento (dispara alerta)';
comment on column dam.licencia.contrato_archivo_id is 'Contrato o comprobante';
comment on column dam.licencia.notas is 'Notas';
comment on column dam.licencia.activo is 'false = ya no vigente';

create table dam.archivo_licencia (
  archivo_id  bigint not null references dam.archivo(id) on delete cascade,
  licencia_id bigint not null references dam.licencia(id),
  primary key (archivo_id, licencia_id)
);
comment on table  dam.archivo_licencia is 'Qué licencia cubre cada archivo (ej. pista musical usada en un video)';
comment on column dam.archivo_licencia.archivo_id is 'Archivo';
comment on column dam.archivo_licencia.licencia_id is 'Licencia';

-- =====================================================================
-- DIR (directorio)
-- =====================================================================
create table dir.proveedor (
  id               bigint generated always as identity primary key,
  ruc              char(11) unique,
  razon_social     text not null,
  nombre_comercial text,
  rubro            text,
  telefono         text,
  correo           text,
  direccion        text,
  notas            text,
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  bigint references seg.usuario(id),
  check (ruc is null or ruc ~ '^[0-9]{11}$')
);
comment on table  dir.proveedor is 'Proveedores (imprentas, viniles, merchandising, equipos)';
comment on column dir.proveedor.ruc is 'RUC de 11 dígitos';
comment on column dir.proveedor.razon_social is 'Razón social';
comment on column dir.proveedor.nombre_comercial is 'Nombre comercial';
comment on column dir.proveedor.rubro is 'Rubro (imprenta, vinil, etc.)';
comment on column dir.proveedor.telefono is 'Teléfono';
comment on column dir.proveedor.correo is 'Correo';
comment on column dir.proveedor.direccion is 'Dirección';
comment on column dir.proveedor.notas is 'Notas (tiempos, calidad, condiciones)';
comment on column dir.proveedor.activo is 'false = ya no se trabaja con él';

create table dir.proveedor_contacto (
  id              bigint generated always as identity primary key,
  proveedor_id    bigint not null references dir.proveedor(id) on delete cascade,
  nombre          text not null,
  cargo           text,
  telefono        text,
  correo          text,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  dir.proveedor_contacto is 'Personas de contacto de cada proveedor';
comment on column dir.proveedor_contacto.proveedor_id is 'Proveedor';
comment on column dir.proveedor_contacto.nombre is 'Nombre';
comment on column dir.proveedor_contacto.cargo is 'Cargo';
comment on column dir.proveedor_contacto.telefono is 'Teléfono';
comment on column dir.proveedor_contacto.correo is 'Correo';

create table dir.talento (
  id                    bigint generated always as identity primary key,
  nombres               text not null,
  apellidos             text not null default '',
  tipo                  text not null check (tipo in ('actor','modelo','influencer','locutor','colaborador_interno','otro')),
  documento_tipo        text check (documento_tipo in ('DNI','CE','PASAPORTE')),
  documento_numero      text,
  telefono              text,
  correo                text,
  redes                 jsonb not null default '{}',
  autoriza_uso_imagen   boolean not null default false,
  autorizacion_vence_en date,
  notas                 text,
  activo                boolean not null default true,
  creado_en             timestamptz not null default now(),
  creado_por            bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en        timestamptz not null default now(),
  actualizado_por       bigint references seg.usuario(id)
);
comment on table  dir.talento is 'Actores, modelos, influencers. Datos personales: acceso restringido (permiso talento.ver_sensible, Ley 29733). NO registrar pacientes';
comment on column dir.talento.nombres is 'Nombres';
comment on column dir.talento.apellidos is 'Apellidos';
comment on column dir.talento.tipo is 'actor | modelo | influencer | locutor | colaborador_interno | otro';
comment on column dir.talento.documento_tipo is 'DNI | CE | PASAPORTE (dato sensible)';
comment on column dir.talento.documento_numero is 'Número de documento (dato sensible, solo con permiso)';
comment on column dir.talento.telefono is 'Teléfono (dato sensible)';
comment on column dir.talento.correo is 'Correo';
comment on column dir.talento.redes is 'Redes sociales, ej. {"instagram":"@x"}';
comment on column dir.talento.autoriza_uso_imagen is 'Firmó autorización de uso de imagen';
comment on column dir.talento.autorizacion_vence_en is 'Vencimiento de la autorización (dispara alerta)';
comment on column dir.talento.notas is 'Notas';
comment on column dir.talento.activo is 'false = ya no se convoca';

create table dir.talento_documento (
  id          bigint generated always as identity primary key,
  talento_id  bigint not null references dir.talento(id) on delete cascade,
  archivo_id  bigint not null references dam.archivo(id),
  tipo        text not null check (tipo in ('autorizacion_imagen','contrato','documento_identidad','otro')),
  vence_en    date,
  creado_en   timestamptz not null default now(),
  creado_por  bigint default aud.usuario_actual() references seg.usuario(id)
);
comment on table  dir.talento_documento is 'Documentos del talento (autorización de imagen, contrato)';
comment on column dir.talento_documento.talento_id is 'Talento';
comment on column dir.talento_documento.archivo_id is 'Archivo en la NAS';
comment on column dir.talento_documento.tipo is 'autorizacion_imagen | contrato | documento_identidad | otro';
comment on column dir.talento_documento.vence_en is 'Vencimiento';

-- =====================================================================
-- PUB (parte 1: campañas, que referencian los trabajos)
-- =====================================================================
create table pub.campana (
  id                     bigint generated always as identity primary key,
  nombre                 text not null,
  objetivo               text,
  fecha_inicio           date,
  fecha_fin              date,
  estado                 text not null default 'planificada' check (estado in ('planificada','activa','cerrada','cancelada')),
  responsable_persona_id bigint references seg.persona(id),
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id),
  check (fecha_fin is null or fecha_inicio is null or fecha_fin >= fecha_inicio)
);
comment on table  pub.campana is 'Campañas que agrupan trabajos, grilla y archivos';
comment on column pub.campana.nombre is 'Nombre de la campaña';
comment on column pub.campana.objetivo is 'Objetivo';
comment on column pub.campana.fecha_inicio is 'Inicio';
comment on column pub.campana.fecha_fin is 'Fin';
comment on column pub.campana.estado is 'planificada | activa | cerrada | cancelada';
comment on column pub.campana.responsable_persona_id is 'Responsable';

-- =====================================================================
-- TIC (tickets)
-- =====================================================================
create table tic.ticket (
  id                     bigint generated always as identity primary key,
  codigo                 text not null unique default cfg.siguiente_codigo('TK'),
  origen                 text not null check (origen in ('formulario','verbal','interno_marketing')),
  solicitante_nombre     text not null,
  solicitante_persona_id bigint references seg.persona(id),
  solicitante_area_id    bigint not null references cat.area(id),
  solicitante_sede_id    bigint references cat.sede(id),
  solicitante_contacto   text,
  titulo                 text not null,
  descripcion            text not null,
  area_destino_id        bigint references cat.area(id),
  tipo_pieza_id          bigint references cat.tipo_pieza(id),
  asignado_persona_id    bigint references seg.persona(id),
  prioridad              text not null default 'normal' check (prioridad in ('baja','normal','alta','urgente')),
  motivo_urgencia        text,
  fecha_deseada          date,
  plazo_acordado         date,
  estado                 text not null default 'nuevo' check (estado in
                           ('nuevo','por_aprobar','requiere_info','aprobado','en_produccion',
                            'por_validar','cerrado','rechazado','duplicado','cancelado')),
  resultado_cierre       text check (resultado_cierre in ('conforme','con_observaciones','no_conforme','sin_respuesta')),
  cerrado_en             timestamptz,
  duplicado_de_id        bigint references tic.ticket(id),
  confidencial           boolean not null default false,
  ip_origen              inet,
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id),
  check (prioridad <> 'urgente' or motivo_urgencia is not null),
  check (estado <> 'duplicado' or duplicado_de_id is not null),
  check (estado not in ('cerrado') or resultado_cierre is not null),
  check (duplicado_de_id is null or duplicado_de_id <> id)
);
create index ix_ticket_estado on tic.ticket (estado);
create index ix_ticket_area_sol on tic.ticket (solicitante_area_id);
create index ix_ticket_creado on tic.ticket (creado_en);
comment on table  tic.ticket is 'Solicitud de otra área (o pedido verbal/interno) a Marketing. Se consulta con su código';
comment on column tic.ticket.codigo is 'Código público, ej. TK-2026-00001. El solicitante lo usa para ver el estado';
comment on column tic.ticket.origen is 'formulario (red interna, sin login) | verbal (lo registra Marketing, ej. Gerencia) | interno_marketing (Diseño <-> Audiovisual)';
comment on column tic.ticket.solicitante_nombre is 'Nombre escrito por el solicitante';
comment on column tic.ticket.solicitante_persona_id is 'Persona del directorio, si se identificó';
comment on column tic.ticket.solicitante_area_id is 'Área que pide';
comment on column tic.ticket.solicitante_sede_id is 'Sede (obligatoria para Recepción)';
comment on column tic.ticket.solicitante_contacto is 'Anexo o correo para coordinar (opcional)';
comment on column tic.ticket.titulo is 'Resumen corto';
comment on column tic.ticket.descripcion is 'Lo que se solicita';
comment on column tic.ticket.area_destino_id is 'Subárea que lo atiende (Diseño o Audiovisual), definida al aprobar';
comment on column tic.ticket.tipo_pieza_id is 'Pieza solicitada, si se conoce';
comment on column tic.ticket.asignado_persona_id is 'Responsable en Marketing';
comment on column tic.ticket.prioridad is 'baja | normal | alta | urgente';
comment on column tic.ticket.motivo_urgencia is 'Obligatorio si es urgente';
comment on column tic.ticket.fecha_deseada is 'Fecha que pide el solicitante';
comment on column tic.ticket.plazo_acordado is 'Plazo coordinado con el solicitante (opcional)';
comment on column tic.ticket.estado is 'nuevo | por_aprobar | requiere_info | aprobado | en_produccion | por_validar | cerrado | rechazado | duplicado | cancelado';
comment on column tic.ticket.resultado_cierre is 'conforme | con_observaciones | no_conforme | sin_respuesta';
comment on column tic.ticket.cerrado_en is 'Fecha de cierre';
comment on column tic.ticket.duplicado_de_id is 'Ticket original si es duplicado';
comment on column tic.ticket.confidencial is 'true = solo lo ven gerencia, coordinación, líderes y participantes';
comment on column tic.ticket.ip_origen is 'IP desde la que se envió el formulario';

create table tic.ticket_archivo (
  ticket_id  bigint not null references tic.ticket(id) on delete cascade,
  archivo_id bigint not null references dam.archivo(id),
  creado_en  timestamptz not null default now(),
  primary key (ticket_id, archivo_id)
);
comment on table  tic.ticket_archivo is 'Adjuntos del ticket (referencias, logos, textos)';
comment on column tic.ticket_archivo.ticket_id is 'Ticket';
comment on column tic.ticket_archivo.archivo_id is 'Archivo';

-- =====================================================================
-- FLUJO: plantillas (configuración de los flujos)
-- =====================================================================
create table flujo.plantilla (
  id              bigint generated always as identity primary key,
  codigo          text not null unique,
  nombre          text not null,
  area_id         bigint not null references cat.area(id),
  grupos_pieza    text[] not null default '{}',
  descripcion     text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en  timestamptz not null default now(),
  actualizado_por bigint references seg.usuario(id)
);
comment on table  flujo.plantilla is 'Definición de un flujo de trabajo (ej. Pieza audiovisual, Pieza gráfica impresa)';
comment on column flujo.plantilla.codigo is 'Código único';
comment on column flujo.plantilla.nombre is 'Nombre visible';
comment on column flujo.plantilla.area_id is 'Subárea dueña del flujo';
comment on column flujo.plantilla.grupos_pieza is 'Grupos de cat.tipo_pieza que usan este flujo por defecto (ej. {impreso}). Al elegir el tipo de pieza se sugiere el flujo';
comment on column flujo.plantilla.descripcion is 'Cuándo se usa';
comment on column flujo.plantilla.activo is 'false = no se ofrece para trabajos nuevos';

create table flujo.plantilla_etapa (
  id               bigint generated always as identity primary key,
  plantilla_id     bigint not null references flujo.plantilla(id) on delete cascade,
  orden            smallint not null,
  codigo           text not null,
  nombre           text not null,
  descripcion      text,
  tipo             text not null check (tipo in ('produccion','registro','publicacion')),
  requiere_archivo boolean not null default false,
  permite_texto    boolean not null default false,
  permite_enlace   boolean not null default true,
  opcional         boolean not null default false,
  horas_estimadas  numeric(6,2),
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  bigint references seg.usuario(id),
  unique (plantilla_id, orden),
  unique (plantilla_id, codigo)
);
comment on table  flujo.plantilla_etapa is 'Etapas de cada flujo, en orden (guion, preproducción, grabación, material, edición, publicación)';
comment on column flujo.plantilla_etapa.plantilla_id is 'Flujo';
comment on column flujo.plantilla_etapa.orden is 'Posición en el flujo';
comment on column flujo.plantilla_etapa.codigo is 'Código de la etapa, ej. GUION';
comment on column flujo.plantilla_etapa.nombre is 'Nombre visible';
comment on column flujo.plantilla_etapa.descripcion is 'Qué se hace en la etapa';
comment on column flujo.plantilla_etapa.tipo is 'produccion (genera versiones) | registro (fecha, horas, lugar; sin archivo obligatorio) | publicacion';
comment on column flujo.plantilla_etapa.requiere_archivo is 'Exige al menos un archivo para enviar a revisión';
comment on column flujo.plantilla_etapa.permite_texto is 'Muestra editor de texto (guiones)';
comment on column flujo.plantilla_etapa.permite_enlace is 'Permite enlace externo (Frame.io, Drive)';
comment on column flujo.plantilla_etapa.opcional is 'Se puede omitir';
comment on column flujo.plantilla_etapa.horas_estimadas is 'Estimación por defecto';

create table flujo.plantilla_nivel (
  id                       bigint generated always as identity primary key,
  plantilla_etapa_id       bigint not null references flujo.plantilla_etapa(id) on delete cascade,
  nivel                    smallint not null check (nivel between 1 and 5),
  nombre                   text not null,
  tipo_aprobador           text not null check (tipo_aprobador in ('rol','solicitante')),
  rol_aprobador_id         bigint references seg.rol(id),
  rol_alterno_id           bigint references seg.rol(id),
  permite_autoaprobacion   boolean not null default false,
  permite_registro_tercero boolean not null default true,
  creado_en                timestamptz not null default now(),
  creado_por               bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en           timestamptz not null default now(),
  actualizado_por          bigint references seg.usuario(id),
  unique (plantilla_etapa_id, nivel),
  check (tipo_aprobador <> 'rol' or rol_aprobador_id is not null)
);
comment on table  flujo.plantilla_nivel is 'Niveles de aprobación de una etapa (1 = revisión interna, 2 = Gerencia). Una etapa sin niveles avanza sola';
comment on column flujo.plantilla_nivel.plantilla_etapa_id is 'Etapa';
comment on column flujo.plantilla_nivel.nivel is 'Orden del nivel (1, 2...)';
comment on column flujo.plantilla_nivel.nombre is 'Ej. Revisión interna, Aprobación Gerencia, Validación del solicitante';
comment on column flujo.plantilla_nivel.tipo_aprobador is 'rol (quien tenga el rol) | solicitante (quien pidió el ticket)';
comment on column flujo.plantilla_nivel.rol_aprobador_id is 'Rol principal que aprueba (ej. gerencia)';
comment on column flujo.plantilla_nivel.rol_alterno_id is 'Rol que también puede aprobar para no trabar el flujo (ej. coordinador)';
comment on column flujo.plantilla_nivel.permite_autoaprobacion is 'true = el autor puede aprobar su propio trabajo en este nivel (revisión interna de líderes)';
comment on column flujo.plantilla_nivel.permite_registro_tercero is 'true = el equipo puede registrar la decisión del aprobador en su nombre (con canal y evidencia)';

-- =====================================================================
-- FLUJO: trabajos
-- =====================================================================
create table flujo.trabajo (
  id                     bigint generated always as identity primary key,
  codigo                 text not null unique default cfg.siguiente_codigo('TR'),
  ticket_id              bigint references tic.ticket(id),
  plantilla_id           bigint not null references flujo.plantilla(id),
  area_id                bigint not null references cat.area(id),
  tipo_pieza_id          bigint references cat.tipo_pieza(id),
  campana_id             bigint references pub.campana(id),
  titulo                 text not null,
  descripcion            text,
  datos                  jsonb not null default '{}',
  responsable_persona_id bigint not null references seg.persona(id),
  prioridad              text not null default 'normal' check (prioridad in ('baja','normal','alta','urgente')),
  estado                 text not null default 'pendiente' check (estado in
                           ('pendiente','en_curso','en_revision','por_corregir','aprobado',
                            'publicado','entregado','en_pausa','descartado')),
  fecha_inicio           date,
  fecha_compromiso       date,
  cerrado_en             timestamptz,
  usa_ia                 boolean not null default false,
  confidencial           boolean not null default false,
  etapa_actual_id        bigint,
  version_final_id       bigint,
  descarte_motivo_id     bigint references cat.motivo(id),
  descarte_detalle       text,
  descartado_en          timestamptz,
  descartado_por         bigint references seg.usuario(id),
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id),
  check (estado <> 'descartado' or (descartado_en is not null and (descarte_motivo_id is not null or descarte_detalle is not null)))
);
create index ix_trabajo_estado on flujo.trabajo (estado);
create index ix_trabajo_responsable on flujo.trabajo (responsable_persona_id);
create index ix_trabajo_ticket on flujo.trabajo (ticket_id);
create index ix_trabajo_area on flujo.trabajo (area_id);
comment on table  flujo.trabajo is 'Un trabajo o pieza de Marketing (un reel, un panel). Recorre las etapas de su plantilla';
comment on column flujo.trabajo.codigo is 'Código, ej. TR-2026-00042 (también nombra la carpeta en la NAS)';
comment on column flujo.trabajo.ticket_id is 'Ticket que lo originó (null si es iniciativa propia). Un ticket puede generar varios trabajos';
comment on column flujo.trabajo.plantilla_id is 'Flujo que sigue';
comment on column flujo.trabajo.area_id is 'Subárea responsable';
comment on column flujo.trabajo.tipo_pieza_id is 'Pieza que se entrega';
comment on column flujo.trabajo.campana_id is 'Campaña a la que pertenece';
comment on column flujo.trabajo.titulo is 'Título';
comment on column flujo.trabajo.descripcion is 'Descripción / brief';
comment on column flujo.trabajo.datos is 'Campos propios del tipo de pieza (formulario dinámico), ej. {"medidas":"3x1 m","material":"vinil"}';
comment on column flujo.trabajo.responsable_persona_id is 'Responsable principal';
comment on column flujo.trabajo.prioridad is 'baja | normal | alta | urgente';
comment on column flujo.trabajo.estado is 'pendiente | en_curso | en_revision | por_corregir | aprobado | publicado | entregado | en_pausa | descartado';
comment on column flujo.trabajo.fecha_inicio is 'Inicio real';
comment on column flujo.trabajo.fecha_compromiso is 'Fecha comprometida';
comment on column flujo.trabajo.cerrado_en is 'Fecha de cierre (publicado, entregado o descartado)';
comment on column flujo.trabajo.usa_ia is 'Se usó IA en la producción';
comment on column flujo.trabajo.confidencial is 'true = practicantes no lo ven salvo que participen';
comment on column flujo.trabajo.etapa_actual_id is 'Etapa en curso (atajo para listados)';
comment on column flujo.trabajo.version_final_id is 'Versión aprobada final: la única publicable';
comment on column flujo.trabajo.descarte_motivo_id is 'Motivo de descarte';
comment on column flujo.trabajo.descarte_detalle is 'Detalle del descarte';
comment on column flujo.trabajo.descartado_en is 'Fecha de descarte (el trabajo hecho se conserva y cuenta en el historial)';
comment on column flujo.trabajo.descartado_por is 'Usuario que lo descartó';

create table flujo.trabajo_participante (
  trabajo_id bigint not null references flujo.trabajo(id) on delete cascade,
  persona_id bigint not null references seg.persona(id),
  rol        text not null check (rol in ('responsable','implicado','apoyo','revisor')),
  creado_en  timestamptz not null default now(),
  creado_por bigint default aud.usuario_actual() references seg.usuario(id),
  primary key (trabajo_id, persona_id, rol)
);
create index ix_trabajo_part_persona on flujo.trabajo_participante (persona_id);
comment on table  flujo.trabajo_participante is 'Personas implicadas en un trabajo (además del responsable)';
comment on column flujo.trabajo_participante.trabajo_id is 'Trabajo';
comment on column flujo.trabajo_participante.persona_id is 'Persona';
comment on column flujo.trabajo_participante.rol is 'responsable | implicado | apoyo | revisor';

create table flujo.trabajo_etapa (
  id                     bigint generated always as identity primary key,
  trabajo_id             bigint not null references flujo.trabajo(id) on delete cascade,
  plantilla_etapa_id     bigint not null references flujo.plantilla_etapa(id),
  orden                  smallint not null,
  nombre                 text not null,
  estado                 text not null default 'pendiente' check (estado in
                           ('pendiente','en_curso','en_revision','por_corregir','aprobada','omitida','descartada')),
  responsable_persona_id bigint references seg.persona(id),
  iniciado_en            timestamptz,
  terminado_en           timestamptz,
  horas_estimadas        numeric(6,2),
  ciclos                 smallint not null default 0,
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id),
  unique (trabajo_id, plantilla_etapa_id),
  unique (trabajo_id, orden)
);
create index ix_trabajo_etapa_resp on flujo.trabajo_etapa (responsable_persona_id) where estado in ('pendiente','en_curso','por_corregir');
comment on table  flujo.trabajo_etapa is 'Etapas concretas de un trabajo (copiadas de la plantilla al crearlo)';
comment on column flujo.trabajo_etapa.trabajo_id is 'Trabajo';
comment on column flujo.trabajo_etapa.plantilla_etapa_id is 'Etapa de la plantilla de la que viene';
comment on column flujo.trabajo_etapa.orden is 'Posición';
comment on column flujo.trabajo_etapa.nombre is 'Nombre (copiado de la plantilla)';
comment on column flujo.trabajo_etapa.estado is 'pendiente | en_curso | en_revision | por_corregir | aprobada | omitida | descartada. Aprobada = bloqueada';
comment on column flujo.trabajo_etapa.responsable_persona_id is 'Quien la ejecuta (puede ser distinto en cada etapa)';
comment on column flujo.trabajo_etapa.iniciado_en is 'Inicio';
comment on column flujo.trabajo_etapa.terminado_en is 'Aprobación o cierre';
comment on column flujo.trabajo_etapa.horas_estimadas is 'Estimación';
comment on column flujo.trabajo_etapa.ciclos is 'Veces que se reabrió por corrección o rehacer';

alter table flujo.trabajo add constraint fk_trabajo_etapa_actual
  foreign key (etapa_actual_id) references flujo.trabajo_etapa(id) on delete set null;

create table flujo.etapa_version (
  id                 bigint generated always as identity primary key,
  trabajo_etapa_id   bigint not null references flujo.trabajo_etapa(id) on delete cascade,
  numero             smallint not null check (numero >= 1),
  estado             text not null default 'borrador' check (estado in
                       ('borrador','enviada','aprobada','observada','rechazada','anulada')),
  nivel_pendiente    smallint,
  contenido          jsonb,
  contenido_texto    text,
  enlace_externo     text,
  notas              text,
  enviada_en         timestamptz,
  enviada_por        bigint references seg.usuario(id),
  cerrada_en         timestamptz,
  origen_aprobacion_id bigint,
  creado_en          timestamptz not null default now(),
  creado_por         bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en     timestamptz not null default now(),
  actualizado_por    bigint references seg.usuario(id),
  unique (trabajo_etapa_id, numero)
);
create index ix_version_estado on flujo.etapa_version (estado) where estado = 'enviada';
create index ix_version_texto on flujo.etapa_version using gin (to_tsvector('spanish', coalesce(contenido_texto, '')));
comment on table  flujo.etapa_version is 'Versiones (v1, v2...) del entregable de una etapa. Una corrección crea una versión nueva; la anterior se conserva';
comment on column flujo.etapa_version.trabajo_etapa_id is 'Etapa del trabajo';
comment on column flujo.etapa_version.numero is 'Número de versión';
comment on column flujo.etapa_version.estado is 'borrador (editable) | enviada (en revisión) | aprobada (bloqueada) | observada | rechazada | anulada';
comment on column flujo.etapa_version.nivel_pendiente is 'Nivel de aprobación que falta (1, 2...). Null si no está en revisión';
comment on column flujo.etapa_version.contenido is 'Contenido del editor (guion) en formato del editor';
comment on column flujo.etapa_version.contenido_texto is 'Texto plano del contenido, para búsqueda';
comment on column flujo.etapa_version.enlace_externo is 'Enlace a Frame.io u otro (opcional, reemplazable mientras no esté aprobada)';
comment on column flujo.etapa_version.notas is 'Notas del autor para el revisor';
comment on column flujo.etapa_version.enviada_en is 'Envío a revisión';
comment on column flujo.etapa_version.enviada_por is 'Autor que la envió';
comment on column flujo.etapa_version.cerrada_en is 'Aprobación, observación o rechazo final';
comment on column flujo.etapa_version.origen_aprobacion_id is 'Decisión (observación/rechazo) que obligó a crear esta versión';

create table flujo.etapa_version_archivo (
  etapa_version_id bigint not null references flujo.etapa_version(id) on delete cascade,
  archivo_id       bigint not null references dam.archivo(id),
  es_principal     boolean not null default false,
  orden            smallint not null default 0,
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  primary key (etapa_version_id, archivo_id)
);
create index ix_version_archivo_archivo on flujo.etapa_version_archivo (archivo_id);
comment on table  flujo.etapa_version_archivo is 'Archivos de cada versión. Una versión aprobada ya no acepta cambios';
comment on column flujo.etapa_version_archivo.etapa_version_id is 'Versión';
comment on column flujo.etapa_version_archivo.archivo_id is 'Archivo';
comment on column flujo.etapa_version_archivo.es_principal is 'Archivo principal (el que se previsualiza)';
comment on column flujo.etapa_version_archivo.orden is 'Orden de presentación';

alter table flujo.trabajo add constraint fk_trabajo_version_final
  foreign key (version_final_id) references flujo.etapa_version(id) on delete set null;

-- =====================================================================
-- FLUJO: aprobaciones, comentarios, historial
-- =====================================================================
create table flujo.aprobacion (
  id                       bigint generated always as identity primary key,
  ticket_id                bigint references tic.ticket(id),
  etapa_version_id         bigint references flujo.etapa_version(id),
  plantilla_nivel_id       bigint references flujo.plantilla_nivel(id),
  nivel                    smallint not null default 1,
  decision                 text not null check (decision in ('aprobado','observado','rechazado')),
  etapa_retorno_id         bigint references flujo.trabajo_etapa(id),
  motivo_id                bigint references cat.motivo(id),
  comentario               text,
  aprobador_persona_id     bigint not null references seg.persona(id),
  registrado_por           bigint not null default aud.usuario_actual() references seg.usuario(id),
  registrado_por_tercero   boolean not null default false,
  canal                    text not null default 'sistema' check (canal in ('sistema','whatsapp','verbal','llamada','correo','reunion')),
  delegacion_id            bigint references seg.delegacion(id),
  evidencia_archivo_id     bigint references dam.archivo(id),
  decidido_en              timestamptz not null default now(),
  registrado_en            timestamptz not null default now(),
  check (num_nonnulls(ticket_id, etapa_version_id) = 1),
  check (decision = 'aprobado' or motivo_id is not null or comentario is not null),
  check (etapa_retorno_id is null or decision <> 'aprobado'),
  check (decidido_en <= registrado_en + interval '5 minutes')
);
create index ix_aprobacion_version on flujo.aprobacion (etapa_version_id);
create index ix_aprobacion_ticket on flujo.aprobacion (ticket_id);
create index ix_aprobacion_aprobador on flujo.aprobacion (aprobador_persona_id);
comment on table  flujo.aprobacion is 'Decisiones de aprobación sobre tickets o versiones. Solo inserción: no se editan ni borran';
comment on column flujo.aprobacion.ticket_id is 'Ticket aprobado/rechazado (excluyente con etapa_version_id)';
comment on column flujo.aprobacion.etapa_version_id is 'Versión revisada (excluyente con ticket_id)';
comment on column flujo.aprobacion.plantilla_nivel_id is 'Nivel de aprobación de la plantilla que se cumple';
comment on column flujo.aprobacion.nivel is 'Número de nivel (1 revisión interna, 2 Gerencia)';
comment on column flujo.aprobacion.decision is 'aprobado | observado (corregir) | rechazado (rehacer)';
comment on column flujo.aprobacion.etapa_retorno_id is 'Etapa desde la que se rehace (la elige Gerencia al rechazar)';
comment on column flujo.aprobacion.motivo_id is 'Motivo estándar (obligatorio motivo o comentario si no se aprueba)';
comment on column flujo.aprobacion.comentario is 'Indicaciones del aprobador';
comment on column flujo.aprobacion.aprobador_persona_id is 'Quién decidió (ej. Yasica), aunque no haya usado el sistema';
comment on column flujo.aprobacion.registrado_por is 'Usuario que registró la decisión en el sistema';
comment on column flujo.aprobacion.registrado_por_tercero is 'true = la decisión la registró otra persona en nombre del aprobador (se calcula solo)';
comment on column flujo.aprobacion.canal is 'Cómo se comunicó la decisión: sistema | whatsapp | verbal | llamada | correo | reunion';
comment on column flujo.aprobacion.delegacion_id is 'Delegación vigente bajo la cual se aprobó';
comment on column flujo.aprobacion.evidencia_archivo_id is 'Captura del mensaje o audio (opcional)';
comment on column flujo.aprobacion.decidido_en is 'Cuándo se tomó la decisión (puede ser antes que el registro)';
comment on column flujo.aprobacion.registrado_en is 'Cuándo se registró en el sistema';

alter table flujo.etapa_version add constraint fk_version_origen_aprobacion
  foreign key (origen_aprobacion_id) references flujo.aprobacion(id);

create table flujo.comentario (
  id               bigint generated always as identity primary key,
  trabajo_id       bigint references flujo.trabajo(id) on delete cascade,
  ticket_id        bigint references tic.ticket(id) on delete cascade,
  etapa_version_id bigint references flujo.etapa_version(id) on delete cascade,
  autor_persona_id bigint references seg.persona(id),
  autor_nombre     text,
  cuerpo           text not null,
  respuesta_a_id   bigint references flujo.comentario(id),
  marca_tiempo_seg numeric(10,3),
  marca_area       jsonb,
  archivo_id       bigint references dam.archivo(id),
  editado_en       timestamptz,
  eliminado_en     timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  check (num_nonnulls(trabajo_id, ticket_id) >= 1),
  check (num_nonnulls(autor_persona_id, autor_nombre) >= 1)
);
create index ix_comentario_trabajo on flujo.comentario (trabajo_id, creado_en);
create index ix_comentario_ticket on flujo.comentario (ticket_id, creado_en);
comment on table  flujo.comentario is 'Comentarios en tickets, trabajos o versiones (con @menciones y marcas sobre la pieza)';
comment on column flujo.comentario.trabajo_id is 'Trabajo';
comment on column flujo.comentario.ticket_id is 'Ticket';
comment on column flujo.comentario.etapa_version_id is 'Versión comentada';
comment on column flujo.comentario.autor_persona_id is 'Autor del equipo';
comment on column flujo.comentario.autor_nombre is 'Autor sin cuenta (solicitante desde la página del ticket)';
comment on column flujo.comentario.cuerpo is 'Texto';
comment on column flujo.comentario.respuesta_a_id is 'Comentario al que responde';
comment on column flujo.comentario.marca_tiempo_seg is 'Segundo del video comentado';
comment on column flujo.comentario.marca_area is 'Zona de la imagen comentada, ej. {"x":0.2,"y":0.4,"w":0.1,"h":0.1}';
comment on column flujo.comentario.archivo_id is 'Adjunto';
comment on column flujo.comentario.editado_en is 'Última edición';
comment on column flujo.comentario.eliminado_en is 'Borrado lógico';

create table flujo.mencion (
  comentario_id bigint not null references flujo.comentario(id) on delete cascade,
  persona_id    bigint not null references seg.persona(id),
  notificado_en timestamptz,
  primary key (comentario_id, persona_id)
);
comment on table  flujo.mencion is '@menciones de un comentario (generan notificación)';
comment on column flujo.mencion.comentario_id is 'Comentario';
comment on column flujo.mencion.persona_id is 'Persona mencionada';
comment on column flujo.mencion.notificado_en is 'Cuándo se notificó';

create table flujo.historial_estado (
  id              bigint generated always as identity primary key,
  entidad         text not null check (entidad in ('ticket','trabajo','trabajo_etapa','etapa_version','requerimiento','grilla_item')),
  entidad_id      bigint not null,
  estado_anterior text,
  estado_nuevo    text not null,
  usuario_id      bigint references seg.usuario(id),
  motivo          text,
  ocurrido_en     timestamptz not null default now()
);
create index ix_historial_entidad on flujo.historial_estado (entidad, entidad_id, ocurrido_en);
create index ix_historial_fecha on flujo.historial_estado (ocurrido_en);
comment on table  flujo.historial_estado is 'Línea de tiempo de cambios de estado (se llena por trigger). Base de tiempos por etapa y reporte del día';
comment on column flujo.historial_estado.entidad is 'ticket | trabajo | trabajo_etapa | etapa_version | requerimiento | grilla_item';
comment on column flujo.historial_estado.entidad_id is 'Id del registro';
comment on column flujo.historial_estado.estado_anterior is 'Estado previo (null al crear)';
comment on column flujo.historial_estado.estado_nuevo is 'Estado nuevo';
comment on column flujo.historial_estado.usuario_id is 'Quién lo cambió';
comment on column flujo.historial_estado.motivo is 'Motivo (SET LOCAL app.motivo)';
comment on column flujo.historial_estado.ocurrido_en is 'Cuándo';

-- =====================================================================
-- OPS: actividades con horas
-- =====================================================================
create table ops.actividad (
  id                     bigint generated always as identity primary key,
  tipo_actividad_id      bigint not null references cat.tipo_actividad(id),
  titulo                 text not null,
  descripcion            text,
  trabajo_id             bigint references flujo.trabajo(id),
  trabajo_etapa_id       bigint references flujo.trabajo_etapa(id),
  responsable_persona_id bigint not null references seg.persona(id),
  fecha                  date not null,
  hora_inicio            time,
  hora_fin               time,
  duracion_min           integer check (duracion_min >= 0),
  sede_id                bigint references cat.sede(id),
  lugar_id               bigint references cat.lugar(id),
  lugar_texto            text,
  estado                 text not null default 'programada' check (estado in ('programada','realizada','cancelada')),
  datos                  jsonb not null default '{}',
  confidencial           boolean not null default false,
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id),
  check (hora_fin is null or hora_inicio is null or hora_fin > hora_inicio)
);
create index ix_actividad_fecha on ops.actividad (fecha);
create index ix_actividad_resp on ops.actividad (responsable_persona_id, fecha);
create index ix_actividad_trabajo on ops.actividad (trabajo_id);
comment on table  ops.actividad is 'Actividades con fecha y horas: grabaciones, reuniones, eventos, descarga de material, apoyo. Alimenta calendario, reporte del día y carga de trabajo';
comment on column ops.actividad.tipo_actividad_id is 'Tipo de actividad';
comment on column ops.actividad.titulo is 'Título';
comment on column ops.actividad.descripcion is 'Detalle';
comment on column ops.actividad.trabajo_id is 'Trabajo relacionado (opcional)';
comment on column ops.actividad.trabajo_etapa_id is 'Etapa relacionada (ej. la etapa Grabación)';
comment on column ops.actividad.responsable_persona_id is 'Quien la realiza / registra';
comment on column ops.actividad.fecha is 'Fecha';
comment on column ops.actividad.hora_inicio is 'Hora de inicio';
comment on column ops.actividad.hora_fin is 'Hora de fin';
comment on column ops.actividad.duracion_min is 'Duración en minutos (calculada por la app si hay horas)';
comment on column ops.actividad.sede_id is 'Sede';
comment on column ops.actividad.lugar_id is 'Lugar externo registrado';
comment on column ops.actividad.lugar_texto is 'Lugar escrito a mano (no se repite)';
comment on column ops.actividad.estado is 'programada | realizada | cancelada (plan semanal de grabaciones = programadas)';
comment on column ops.actividad.datos is 'Campos propios del tipo (equipos usados, tomas, etc.)';
comment on column ops.actividad.confidencial is 'Oculta a practicantes no participantes';

create table ops.actividad_participante (
  id           bigint generated always as identity primary key,
  actividad_id bigint not null references ops.actividad(id) on delete cascade,
  persona_id   bigint references seg.persona(id),
  talento_id   bigint references dir.talento(id),
  rol          text,
  creado_en    timestamptz not null default now(),
  check (num_nonnulls(persona_id, talento_id) = 1)
);
create unique index ux_act_part_persona on ops.actividad_participante (actividad_id, persona_id) where persona_id is not null;
create unique index ux_act_part_talento on ops.actividad_participante (actividad_id, talento_id) where talento_id is not null;
comment on table  ops.actividad_participante is 'Quiénes participan en la actividad (equipo o talentos)';
comment on column ops.actividad_participante.actividad_id is 'Actividad';
comment on column ops.actividad_participante.persona_id is 'Persona del equipo';
comment on column ops.actividad_participante.talento_id is 'Talento';
comment on column ops.actividad_participante.rol is 'Ej. cámara, sonido, actor principal';

-- =====================================================================
-- PUB: grilla y publicaciones
-- =====================================================================
create table pub.grilla_item (
  id                     bigint generated always as identity primary key,
  fecha_programada       date not null,
  canal_id               bigint not null references cat.canal(id),
  tipo_pieza_id          bigint references cat.tipo_pieza(id),
  campana_id             bigint references pub.campana(id),
  tema                   text not null,
  copy                   text,
  responsable_persona_id bigint references seg.persona(id),
  trabajo_id             bigint references flujo.trabajo(id),
  estado                 text not null default 'idea' check (estado in ('idea','planificado','en_produccion','listo','publicado','cancelado')),
  notas                  text,
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id)
);
create index ix_grilla_fecha on pub.grilla_item (fecha_programada);
comment on table  pub.grilla_item is 'Grilla de contenidos: qué se publica, en qué red y qué día';
comment on column pub.grilla_item.fecha_programada is 'Fecha prevista de publicación';
comment on column pub.grilla_item.canal_id is 'Red o canal';
comment on column pub.grilla_item.tipo_pieza_id is 'Formato (reel, post, historia)';
comment on column pub.grilla_item.campana_id is 'Campaña';
comment on column pub.grilla_item.tema is 'Tema o idea';
comment on column pub.grilla_item.copy is 'Texto de la publicación';
comment on column pub.grilla_item.responsable_persona_id is 'Responsable';
comment on column pub.grilla_item.trabajo_id is 'Trabajo que la produce (se vincula al crearlo)';
comment on column pub.grilla_item.estado is 'idea | planificado | en_produccion | listo | publicado | cancelado';
comment on column pub.grilla_item.notas is 'Notas';

create table pub.publicacion (
  id               bigint generated always as identity primary key,
  trabajo_id       bigint not null references flujo.trabajo(id),
  etapa_version_id bigint references flujo.etapa_version(id),
  archivo_id       bigint references dam.archivo(id),
  canal_id         bigint not null references cat.canal(id),
  grilla_item_id   bigint references pub.grilla_item(id),
  tipo             text not null check (tipo in ('publicado','impreso','entregado','instalado')),
  publicado_en     timestamptz not null,
  enlace           text,
  cantidad         integer check (cantidad > 0),
  sede_id          bigint references cat.sede(id),
  notas            text,
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  bigint references seg.usuario(id)
);
create index ix_publicacion_trabajo on pub.publicacion (trabajo_id);
create index ix_publicacion_fecha on pub.publicacion (publicado_en);
comment on table  pub.publicacion is 'Registro de lo publicado, impreso, entregado o instalado, con la versión final usada';
comment on column pub.publicacion.trabajo_id is 'Trabajo';
comment on column pub.publicacion.etapa_version_id is 'Versión aprobada publicada';
comment on column pub.publicacion.archivo_id is 'Archivo exacto publicado';
comment on column pub.publicacion.canal_id is 'Canal';
comment on column pub.publicacion.grilla_item_id is 'Ítem de la grilla que cumple';
comment on column pub.publicacion.tipo is 'publicado (redes/web) | impreso | entregado (al área) | instalado (en sede)';
comment on column pub.publicacion.publicado_en is 'Fecha y hora';
comment on column pub.publicacion.enlace is 'URL de la publicación';
comment on column pub.publicacion.cantidad is 'Cantidad impresa';
comment on column pub.publicacion.sede_id is 'Sede donde se instaló o entregó';
comment on column pub.publicacion.notas is 'Notas';

-- =====================================================================
-- COMPRAS / LOGÍSTICA
-- =====================================================================
create table compras.requerimiento (
  id                     bigint generated always as identity primary key,
  codigo                 text not null unique default cfg.siguiente_codigo('RQ'),
  tipo_id                bigint not null references cat.tipo_requerimiento(id),
  titulo                 text not null,
  descripcion            text,
  solicitante_persona_id bigint not null references seg.persona(id),
  responsable_persona_id bigint references seg.persona(id),
  trabajo_id             bigint references flujo.trabajo(id),
  actividad_id           bigint references ops.actividad(id),
  proveedor_id           bigint references dir.proveedor(id),
  sede_origen_id         bigint references cat.sede(id),
  sede_destino_id        bigint references cat.sede(id),
  lugar_id               bigint references cat.lugar(id),
  fecha_requerida        date,
  fecha_programada       timestamptz,
  ruta_detalle           text,
  orden_servicio         text,
  moneda                 char(3) not null default 'PEN',
  monto_estimado         numeric(12,2) check (monto_estimado >= 0),
  monto_final            numeric(12,2) check (monto_final >= 0),
  estado                 text not null default 'pendiente' check (estado in
                           ('pendiente','en_gestion','programado','atendido','observado','cancelado')),
  observacion            text,
  atendido_en            timestamptz,
  confidencial           boolean not null default false,
  creado_en              timestamptz not null default now(),
  creado_por             bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        bigint references seg.usuario(id)
);
create index ix_req_estado on compras.requerimiento (estado);
create index ix_req_responsable on compras.requerimiento (responsable_persona_id);
comment on table  compras.requerimiento is 'Pedidos de Marketing a Compras/Logística (Renzo): compras, ajustes de precio, traslados desde Surquillo, choferes para eventos, impresión, OS';
comment on column compras.requerimiento.codigo is 'Código, ej. RQ-2026-00007';
comment on column compras.requerimiento.tipo_id is 'Tipo de requerimiento';
comment on column compras.requerimiento.titulo is 'Resumen';
comment on column compras.requerimiento.descripcion is 'Detalle';
comment on column compras.requerimiento.solicitante_persona_id is 'Quien pide (normalmente Diseño)';
comment on column compras.requerimiento.responsable_persona_id is 'Quien atiende en Compras';
comment on column compras.requerimiento.trabajo_id is 'Trabajo que lo origina';
comment on column compras.requerimiento.actividad_id is 'Evento o grabación que lo origina (movilidad, traslado)';
comment on column compras.requerimiento.proveedor_id is 'Proveedor';
comment on column compras.requerimiento.sede_origen_id is 'Origen del traslado (ej. Surquillo)';
comment on column compras.requerimiento.sede_destino_id is 'Destino del traslado (ej. CEJA)';
comment on column compras.requerimiento.lugar_id is 'Destino fuera de sedes';
comment on column compras.requerimiento.fecha_requerida is 'Para cuándo se necesita';
comment on column compras.requerimiento.fecha_programada is 'Cuándo lo programó Compras (ruta, entrega)';
comment on column compras.requerimiento.ruta_detalle is 'Ruta o chofer asignado';
comment on column compras.requerimiento.orden_servicio is 'Número de orden de servicio u orden de compra';
comment on column compras.requerimiento.moneda is 'PEN | USD';
comment on column compras.requerimiento.monto_estimado is 'Monto estimado';
comment on column compras.requerimiento.monto_final is 'Monto final pagado';
comment on column compras.requerimiento.estado is 'pendiente | en_gestion | programado | atendido | observado | cancelado';
comment on column compras.requerimiento.observacion is 'Observación de Compras';
comment on column compras.requerimiento.atendido_en is 'Fecha de atención';
comment on column compras.requerimiento.confidencial is 'Restringe la visibilidad';

create table compras.requerimiento_item (
  id               bigint generated always as identity primary key,
  requerimiento_id bigint not null references compras.requerimiento(id) on delete cascade,
  descripcion      text not null,
  cantidad         numeric(12,2) not null default 1 check (cantidad > 0),
  unidad           text not null default 'und',
  precio_unitario  numeric(12,2) check (precio_unitario >= 0),
  creado_en        timestamptz not null default now(),
  creado_por       bigint default aud.usuario_actual() references seg.usuario(id),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  bigint references seg.usuario(id)
);
comment on table  compras.requerimiento_item is 'Artículos de un requerimiento de compra';
comment on column compras.requerimiento_item.requerimiento_id is 'Requerimiento';
comment on column compras.requerimiento_item.descripcion is 'Artículo';
comment on column compras.requerimiento_item.cantidad is 'Cantidad';
comment on column compras.requerimiento_item.unidad is 'Unidad (und, m2, millar)';
comment on column compras.requerimiento_item.precio_unitario is 'Precio unitario vigente';

create table compras.ajuste_precio (
  id                bigint generated always as identity primary key,
  requerimiento_id  bigint not null references compras.requerimiento(id) on delete cascade,
  item_id           bigint references compras.requerimiento_item(id) on delete cascade,
  precio_anterior   numeric(12,2) not null,
  precio_nuevo      numeric(12,2) not null check (precio_nuevo >= 0),
  motivo            text not null,
  realizado_por_persona_id bigint not null references seg.persona(id),
  creado_en         timestamptz not null default now(),
  creado_por        bigint default aud.usuario_actual() references seg.usuario(id)
);
comment on table  compras.ajuste_precio is 'Ajustes de precio negociados (los hace Compras o Diseño); queda quién y por qué';
comment on column compras.ajuste_precio.requerimiento_id is 'Requerimiento';
comment on column compras.ajuste_precio.item_id is 'Artículo ajustado (null = monto total)';
comment on column compras.ajuste_precio.precio_anterior is 'Precio antes';
comment on column compras.ajuste_precio.precio_nuevo is 'Precio después';
comment on column compras.ajuste_precio.motivo is 'Motivo del ajuste';
comment on column compras.ajuste_precio.realizado_por_persona_id is 'Quien negoció el ajuste';

create table compras.requerimiento_archivo (
  requerimiento_id bigint not null references compras.requerimiento(id) on delete cascade,
  archivo_id       bigint not null references dam.archivo(id),
  tipo             text not null default 'adjunto' check (tipo in ('adjunto','cotizacion','comprobante','arte_impresion')),
  creado_en        timestamptz not null default now(),
  primary key (requerimiento_id, archivo_id)
);
comment on table  compras.requerimiento_archivo is 'Adjuntos: cotizaciones, comprobantes, artes para impresión';
comment on column compras.requerimiento_archivo.requerimiento_id is 'Requerimiento';
comment on column compras.requerimiento_archivo.archivo_id is 'Archivo';
comment on column compras.requerimiento_archivo.tipo is 'adjunto | cotizacion | comprobante | arte_impresion';

-- =====================================================================
-- NOTIF
-- =====================================================================
create table notif.notificacion (
  id                 bigint generated always as identity primary key,
  persona_id         bigint not null references seg.persona(id),
  tipo               text not null check (tipo in ('aprobacion_pendiente','aprobado','correccion','rechazo','mencion',
                                                   'asignacion','atraso','ticket_nuevo','requerimiento','vencimiento')),
  titulo             text not null,
  cuerpo             text,
  enlace             text,
  entidad            text,
  entidad_id         bigint,
  leida_en           timestamptz,
  enviada_push_en    timestamptz,
  enviada_correo_en  timestamptz,
  creado_en          timestamptz not null default now()
);
create index ix_notif_pendientes on notif.notificacion (persona_id, creado_en desc) where leida_en is null;
comment on table  notif.notificacion is 'Avisos a cada persona (campana en la app, push y correo). No se audita fila a fila';
comment on column notif.notificacion.persona_id is 'Destinatario';
comment on column notif.notificacion.tipo is 'Tipo de aviso';
comment on column notif.notificacion.titulo is 'Título';
comment on column notif.notificacion.cuerpo is 'Texto';
comment on column notif.notificacion.enlace is 'Ruta dentro de la app';
comment on column notif.notificacion.entidad is 'Entidad relacionada (trabajo, ticket...)';
comment on column notif.notificacion.entidad_id is 'Id de la entidad';
comment on column notif.notificacion.leida_en is 'Lectura';
comment on column notif.notificacion.enviada_push_en is 'Envío push';
comment on column notif.notificacion.enviada_correo_en is 'Envío por correo';

create table notif.suscripcion_push (
  id          bigint generated always as identity primary key,
  persona_id  bigint not null references seg.persona(id),
  endpoint    text not null unique,
  p256dh      text not null,
  auth_clave  text not null,
  agente      text,
  creado_en   timestamptz not null default now(),
  ultimo_ok_en timestamptz
);
comment on table  notif.suscripcion_push is 'Dispositivos suscritos a notificaciones push (PWA)';
comment on column notif.suscripcion_push.persona_id is 'Dueño';
comment on column notif.suscripcion_push.endpoint is 'Endpoint del navegador';
comment on column notif.suscripcion_push.p256dh is 'Llave pública del dispositivo';
comment on column notif.suscripcion_push.auth_clave is 'Secreto de autenticación del dispositivo';
comment on column notif.suscripcion_push.agente is 'Navegador / dispositivo';
comment on column notif.suscripcion_push.ultimo_ok_en is 'Último envío exitoso';

create table notif.preferencia (
  persona_id bigint not null references seg.persona(id) on delete cascade,
  tipo       text not null,
  canal      text not null check (canal in ('app','push','correo')),
  activo     boolean not null default true,
  primary key (persona_id, tipo, canal)
);
comment on table  notif.preferencia is 'Qué avisos quiere recibir cada persona y por qué canal';
comment on column notif.preferencia.persona_id is 'Persona';
comment on column notif.preferencia.tipo is 'Tipo de aviso';
comment on column notif.preferencia.canal is 'app | push | correo';
comment on column notif.preferencia.activo is 'Recibir o no';

-- =====================================================================
-- AUD: tablas de auditoría
-- =====================================================================
create table aud.registro_cambio (
  id               bigint generated always as identity primary key,
  esquema          text not null,
  tabla            text not null,
  registro_id      text,
  operacion        char(1) not null check (operacion in ('I','U','D')),
  datos_antes      jsonb,
  datos_despues    jsonb,
  campos_cambiados text[],
  usuario_id       bigint,
  ip               inet,
  transaccion_id   bigint not null default txid_current(),
  ocurrido_en      timestamptz not null default now()
);
create index ix_regcambio_registro on aud.registro_cambio (esquema, tabla, registro_id);
create index ix_regcambio_usuario on aud.registro_cambio (usuario_id, ocurrido_en);
create index ix_regcambio_fecha on aud.registro_cambio using brin (ocurrido_en);
comment on table  aud.registro_cambio is 'Bitácora automática de cada INSERT/UPDATE/DELETE: antes, después, quién y desde dónde. Solo inserción';
comment on column aud.registro_cambio.esquema is 'Esquema de la tabla';
comment on column aud.registro_cambio.tabla is 'Tabla';
comment on column aud.registro_cambio.registro_id is 'Id del registro afectado (texto)';
comment on column aud.registro_cambio.operacion is 'I = alta, U = cambio, D = baja';
comment on column aud.registro_cambio.datos_antes is 'Fila antes del cambio (sin columnas secretas)';
comment on column aud.registro_cambio.datos_despues is 'Fila después del cambio (sin columnas secretas)';
comment on column aud.registro_cambio.campos_cambiados is 'Columnas que cambiaron (solo U)';
comment on column aud.registro_cambio.usuario_id is 'Usuario de la app (app.usuario_id)';
comment on column aud.registro_cambio.ip is 'IP del cliente (app.ip)';
comment on column aud.registro_cambio.transaccion_id is 'Transacción: agrupa cambios hechos en una sola acción';
comment on column aud.registro_cambio.ocurrido_en is 'Cuándo';

create table aud.evento_seguridad (
  id                 bigint generated always as identity primary key,
  usuario_id         bigint,
  usuario_intentado  text,
  tipo               text not null check (tipo in ('login_ok','login_fallido','logout','bloqueo','desbloqueo',
                                                   'cambio_contrasena','reseteo_contrasena','rol_asignado','rol_retirado',
                                                   'acceso_denegado','descarga_archivo','exportacion')),
  ip                 inet,
  agente             text,
  detalle            jsonb not null default '{}',
  ocurrido_en        timestamptz not null default now()
);
create index ix_evseg_usuario on aud.evento_seguridad (usuario_id, ocurrido_en);
create index ix_evseg_fecha on aud.evento_seguridad using brin (ocurrido_en);
comment on table  aud.evento_seguridad is 'Eventos de seguridad: ingresos, fallos, bloqueos, cambios de rol, descargas. Solo inserción';
comment on column aud.evento_seguridad.usuario_id is 'Usuario (si se identificó)';
comment on column aud.evento_seguridad.usuario_intentado is 'Usuario escrito en un intento fallido';
comment on column aud.evento_seguridad.tipo is 'Tipo de evento';
comment on column aud.evento_seguridad.ip is 'IP de origen';
comment on column aud.evento_seguridad.agente is 'Navegador / dispositivo';
comment on column aud.evento_seguridad.detalle is 'Datos adicionales';
comment on column aud.evento_seguridad.ocurrido_en is 'Cuándo';

-- =====================================================================
-- FUNCIONES DE TRIGGER
-- =====================================================================

-- Sello de última modificación
create or replace function aud.fn_sello_actualizado() returns trigger
language plpgsql as $$
begin
  new.actualizado_en := now();
  new.actualizado_por := aud.usuario_actual();
  return new;
end $$;

-- Auditoría genérica (omite columnas secretas)
create or replace function aud.fn_auditar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_antes   jsonb;
  v_despues jsonb;
  v_campos  text[];
  v_omitir  text[] := array['hash_contrasena','mfa_secreto','token_hash','p256dh','auth_clave'];
begin
  if tg_op in ('UPDATE','DELETE') then v_antes   := to_jsonb(old) - v_omitir; end if;
  if tg_op in ('INSERT','UPDATE') then v_despues := to_jsonb(new) - v_omitir; end if;

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_campos
      from jsonb_object_keys(v_despues) as k
     where (v_despues -> k) is distinct from (v_antes -> k)
       and k not in ('actualizado_en','actualizado_por');
    if v_campos is null then
      return null;  -- no cambió nada relevante
    end if;
  end if;

  insert into aud.registro_cambio
    (esquema, tabla, registro_id, operacion, datos_antes, datos_despues, campos_cambiados, usuario_id, ip)
  values
    (tg_table_schema, tg_table_name,
     coalesce(v_despues ->> 'id', v_antes ->> 'id'),
     left(tg_op, 1), v_antes, v_despues, v_campos,
     aud.usuario_actual(), aud.ip_actual());
  return null;
end $$;

-- Historial de estados (tg_argv[0] = nombre de la entidad)
create or replace function aud.fn_historial_estado() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into flujo.historial_estado (entidad, entidad_id, estado_anterior, estado_nuevo, usuario_id, motivo)
    values (tg_argv[0], new.id, null, new.estado, aud.usuario_actual(), nullif(current_setting('app.motivo', true), ''));
  elsif new.estado is distinct from old.estado then
    insert into flujo.historial_estado (entidad, entidad_id, estado_anterior, estado_nuevo, usuario_id, motivo)
    values (tg_argv[0], new.id, old.estado, new.estado, aud.usuario_actual(), nullif(current_setting('app.motivo', true), ''));
  end if;
  return null;
end $$;

-- Tablas de solo inserción
create or replace function aud.fn_solo_insercion() returns trigger
language plpgsql as $$
begin
  raise exception 'La tabla %.% es de solo inserción: registre un nuevo movimiento en lugar de modificar o borrar', tg_table_schema, tg_table_name
    using errcode = 'P0001';
end $$;

-- Una versión aprobada no se modifica
create or replace function flujo.fn_bloquear_version_aprobada() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.estado = 'aprobada' then
      raise exception 'La versión % está aprobada y no se puede borrar', old.id using errcode = 'P0002';
    end if;
    return old;
  end if;
  if old.estado = 'aprobada'
     and (new.estado, new.contenido, new.contenido_texto, new.enlace_externo, new.numero, new.trabajo_etapa_id)
         is distinct from
         (old.estado, old.contenido, old.contenido_texto, old.enlace_externo, old.numero, old.trabajo_etapa_id) then
    raise exception 'La versión % está aprobada: para cambiarla, Gerencia debe mandarla a rehacer (se crea una versión nueva)', old.id
      using errcode = 'P0002';
  end if;
  return new;
end $$;

-- No se agregan ni quitan archivos de una versión aprobada
create or replace function flujo.fn_bloquear_archivos_version() returns trigger
language plpgsql as $$
declare v_estado text;
begin
  select estado into v_estado from flujo.etapa_version
   where id = coalesce(new.etapa_version_id, old.etapa_version_id);
  if v_estado = 'aprobada' then
    raise exception 'No se pueden cambiar los archivos de una versión aprobada' using errcode = 'P0002';
  end if;
  return coalesce(new, old);
end $$;

-- Reglas de aprobación
create or replace function flujo.fn_validar_aprobacion() returns trigger
language plpgsql as $$
declare
  v_persona_registra bigint;
  v_autor            bigint;
  v_nivel            flujo.plantilla_nivel%rowtype;
begin
  select persona_id into v_persona_registra from seg.usuario where id = new.registrado_por;

  -- ¿La registró alguien distinto al aprobador? (ej. Lizet registra la aprobación de Yasica)
  new.registrado_por_tercero := v_persona_registra is distinct from new.aprobador_persona_id;
  if new.registrado_por_tercero and new.canal = 'sistema' then
    raise exception 'Si registra la decisión de otra persona, indique por qué canal la comunicó (whatsapp, verbal, llamada, correo, reunión)'
      using errcode = 'P0003';
  end if;

  if new.plantilla_nivel_id is not null then
    select * into v_nivel from flujo.plantilla_nivel where id = new.plantilla_nivel_id;
    new.nivel := v_nivel.nivel;

    if new.registrado_por_tercero and not v_nivel.permite_registro_tercero then
      raise exception 'El nivel "%" exige que el aprobador decida en el sistema', v_nivel.nombre using errcode = 'P0003';
    end if;

    if new.etapa_version_id is not null and not v_nivel.permite_autoaprobacion then
      select u.persona_id into v_autor
        from flujo.etapa_version ev join seg.usuario u on u.id = ev.enviada_por
       where ev.id = new.etapa_version_id;
      if v_autor = new.aprobador_persona_id then
        raise exception 'Nadie aprueba su propio trabajo en el nivel "%"', v_nivel.nombre using errcode = 'P0003';
      end if;
    end if;
  end if;

  new.registrado_en := now();
  return new;
end $$;

-- =====================================================================
-- TRIGGERS ESPECÍFICOS
-- =====================================================================
create trigger trg_version_bloqueo before update or delete on flujo.etapa_version
  for each row execute function flujo.fn_bloquear_version_aprobada();

create trigger trg_version_archivo_bloqueo before insert or update or delete on flujo.etapa_version_archivo
  for each row execute function flujo.fn_bloquear_archivos_version();

create trigger trg_aprobacion_validar before insert on flujo.aprobacion
  for each row execute function flujo.fn_validar_aprobacion();

create trigger trg_aprobacion_inmutable before update or delete on flujo.aprobacion
  for each row execute function aud.fn_solo_insercion();
create trigger trg_regcambio_inmutable before update or delete on aud.registro_cambio
  for each row execute function aud.fn_solo_insercion();
create trigger trg_evseg_inmutable before update or delete on aud.evento_seguridad
  for each row execute function aud.fn_solo_insercion();
create trigger trg_historial_inmutable before update or delete on flujo.historial_estado
  for each row execute function aud.fn_solo_insercion();

create trigger trg_hist_ticket        after insert or update of estado on tic.ticket
  for each row execute function aud.fn_historial_estado('ticket');
create trigger trg_hist_trabajo       after insert or update of estado on flujo.trabajo
  for each row execute function aud.fn_historial_estado('trabajo');
create trigger trg_hist_trabajo_etapa after insert or update of estado on flujo.trabajo_etapa
  for each row execute function aud.fn_historial_estado('trabajo_etapa');
create trigger trg_hist_version       after insert or update of estado on flujo.etapa_version
  for each row execute function aud.fn_historial_estado('etapa_version');
create trigger trg_hist_requerimiento after insert or update of estado on compras.requerimiento
  for each row execute function aud.fn_historial_estado('requerimiento');
create trigger trg_hist_grilla        after insert or update of estado on pub.grilla_item
  for each row execute function aud.fn_historial_estado('grilla_item');

-- =====================================================================
-- TRIGGERS GENÉRICOS: auditoría + sello de actualización en todas las tablas
-- (excepto bitácoras y tablas de alto volumen sin valor de auditoría)
-- =====================================================================
do $$
declare
  t record;
  v_excluir text[] := array[
    'aud.registro_cambio','aud.evento_seguridad','flujo.historial_estado',
    'seg.sesion','notif.notificacion','cfg.correlativo'];
begin
  for t in
    select n.nspname as esquema, c.relname as tabla
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r'
       and n.nspname in ('cfg','seg','cat','tic','flujo','ops','dam','pub','compras','dir','notif')
  loop
    continue when (t.esquema || '.' || t.tabla) = any (v_excluir);

    execute format('create trigger trg_auditoria after insert or update or delete on %I.%I
                    for each row execute function aud.fn_auditar()', t.esquema, t.tabla);

    if exists (select 1 from information_schema.columns
                where table_schema = t.esquema and table_name = t.tabla and column_name = 'actualizado_por')
       and exists (select 1 from information_schema.columns
                where table_schema = t.esquema and table_name = t.tabla and column_name = 'actualizado_en') then
      execute format('create trigger trg_sello before update on %I.%I
                      for each row execute function aud.fn_sello_actualizado()', t.esquema, t.tabla);
    end if;
  end loop;
end $$;

-- =====================================================================
-- REP: vistas de reportes
-- =====================================================================
create or replace view rep.v_reporte_dia as
select (h.ocurrido_en at time zone 'America/Lima')::date as fecha,
       'cambio_estado'::text as tipo,
       h.entidad, h.entidad_id,
       h.estado_anterior, h.estado_nuevo,
       u.persona_id,
       h.ocurrido_en,
       null::integer as duracion_min
  from flujo.historial_estado h
  left join seg.usuario u on u.id = h.usuario_id
union all
select a.fecha, 'actividad', 'actividad', a.id, null, a.estado,
       a.responsable_persona_id,
       a.creado_en, a.duracion_min
  from ops.actividad a
 where a.estado = 'realizada';
comment on view rep.v_reporte_dia is 'Lo hecho cada día (filtrar por fecha = hoy): cambios de estado y actividades realizadas. Corrige el error de v3 que usaba la fecha fin';

create or replace view rep.v_carga_persona as
select p.id as persona_id,
       p.nombres || ' ' || p.apellidos as persona,
       count(*) filter (where te.estado in ('pendiente','en_curso'))  as etapas_activas,
       count(*) filter (where te.estado = 'por_corregir')             as por_corregir,
       count(*) filter (where te.estado = 'en_revision')              as en_revision,
       coalesce(sum(te.horas_estimadas) filter (where te.estado in ('pendiente','en_curso','por_corregir')), 0) as horas_estimadas_pendientes
  from seg.persona p
  join flujo.trabajo_etapa te on te.responsable_persona_id = p.id
  join flujo.trabajo t on t.id = te.trabajo_id and t.estado not in ('descartado','publicado','entregado')
 group by p.id, p.nombres, p.apellidos;
comment on view rep.v_carga_persona is 'Carga de trabajo abierta por persona';

create or replace view rep.v_tiempo_etapa as
select te.id as trabajo_etapa_id, t.codigo as trabajo, te.nombre as etapa,
       h.estado_nuevo as estado,
       h.ocurrido_en as desde,
       lead(h.ocurrido_en) over (partition by h.entidad_id order by h.ocurrido_en) as hasta,
       lead(h.ocurrido_en) over (partition by h.entidad_id order by h.ocurrido_en) - h.ocurrido_en as duracion
  from flujo.historial_estado h
  join flujo.trabajo_etapa te on te.id = h.entidad_id
  join flujo.trabajo t on t.id = te.trabajo_id
 where h.entidad = 'trabajo_etapa';
comment on view rep.v_tiempo_etapa is 'Cuánto tiempo pasó cada etapa en cada estado (cuellos de botella: estado en_revision)';

create or replace view rep.v_rondas_correccion as
select t.id as trabajo_id, t.codigo, t.titulo, te.nombre as etapa,
       count(ev.id)                                       as versiones,
       count(ev.id) filter (where ev.estado = 'observada') as observadas,
       count(ev.id) filter (where ev.estado = 'rechazada') as rechazadas,
       max(te.ciclos)                                     as ciclos
  from flujo.trabajo t
  join flujo.trabajo_etapa te on te.trabajo_id = t.id
  left join flujo.etapa_version ev on ev.trabajo_etapa_id = te.id
 group by t.id, t.codigo, t.titulo, te.id, te.nombre;
comment on view rep.v_rondas_correccion is 'Versiones y rondas de corrección por etapa (se presenta como historial, no como falta)';

create or replace view rep.v_aprobaciones_terceros as
select a.id, a.decidido_en, a.registrado_en, a.decision, a.canal,
       ap.nombres || ' ' || ap.apellidos as aprobador,
       rp.nombres || ' ' || rp.apellidos as registrado_por,
       coalesce(t.codigo, tk.codigo) as referencia,
       a.evidencia_archivo_id is not null as tiene_evidencia
  from flujo.aprobacion a
  join seg.persona ap on ap.id = a.aprobador_persona_id
  join seg.usuario ru on ru.id = a.registrado_por
  join seg.persona rp on rp.id = ru.persona_id
  left join flujo.etapa_version ev on ev.id = a.etapa_version_id
  left join flujo.trabajo_etapa te on te.id = ev.trabajo_etapa_id
  left join flujo.trabajo t on t.id = te.trabajo_id
  left join tic.ticket tk on tk.id = a.ticket_id
 where a.registrado_por_tercero;
comment on view rep.v_aprobaciones_terceros is 'Decisiones registradas en nombre de otro (ej. aprobaciones de Gerencia por WhatsApp), para control del controller';

create or replace view rep.v_permisos_vigentes as
select ur.usuario_id, u.persona_id, r.codigo as rol, ur.area_id, p.codigo as permiso
  from seg.usuario_rol ur
  join seg.usuario u on u.id = ur.usuario_id and u.activo
  join seg.rol r on r.id = ur.rol_id and r.activo
  join seg.rol_permiso rp on rp.rol_id = r.id
  join seg.permiso p on p.id = rp.permiso_id
 where ur.vigente_desde <= current_date
   and (ur.vigente_hasta is null or ur.vigente_hasta >= current_date);
comment on view rep.v_permisos_vigentes is 'Permisos efectivos hoy por usuario (la app consulta esta vista para autorizar)';
