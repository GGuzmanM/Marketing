# Diccionario de datos — Sistema de Marketing Limablue

Generado automáticamente desde la base de datos (`01_esquema.sql` + `migraciones/`).
Si cambia el esquema, se vuelve a generar.

**Leyenda:** PK = llave primaria · FK = llave foránea (apunta a otra tabla) · UQ = valor único · Nulo "No" = obligatorio.

**Columnas comunes de auditoría** (en casi todas las tablas, no se repiten en la explicación):
`creado_en`, `creado_por` (quién y cuándo creó la fila), `actualizado_en`, `actualizado_por` (último cambio, lo llena un trigger).
Además, cada alta, cambio y baja queda en `aud.registro_cambio` con el antes y el después.

## Índice
- **seg** — Seguridad: personas, usuarios, roles, permisos, delegaciones y sesiones: [delegacion](#segdelegacion), [permiso](#segpermiso), [persona](#segpersona), [rol](#segrol), [rol_permiso](#segrol_permiso), [sesion](#segsesion), [usuario](#segusuario), [usuario_rol](#segusuario_rol)
- **cat** — Catálogos editables por el negocio sin tocar código: [area](#catarea), [canal](#catcanal), [lugar](#catlugar), [motivo](#catmotivo), [sede](#catsede), [tipo_actividad](#cattipo_actividad), [tipo_pieza](#cattipo_pieza), [tipo_requerimiento](#cattipo_requerimiento)
- **tic** — Tickets: solicitudes de otras áreas a Marketing: [ticket](#ticticket), [ticket_archivo](#ticticket_archivo)
- **flujo** — Trabajos, etapas, versiones, aprobaciones, comentarios e historial de estados: [aprobacion](#flujoaprobacion), [comentario](#flujocomentario), [etapa_version](#flujoetapa_version), [etapa_version_archivo](#flujoetapa_version_archivo), [historial_estado](#flujohistorial_estado), [mencion](#flujomencion), [plantilla](#flujoplantilla), [plantilla_etapa](#flujoplantilla_etapa), [plantilla_nivel](#flujoplantilla_nivel), [trabajo](#flujotrabajo), [trabajo_etapa](#flujotrabajo_etapa), [trabajo_participante](#flujotrabajo_participante)
- **ops** — Actividades con horas: grabaciones, reuniones, eventos, apoyo: [actividad](#opsactividad), [actividad_participante](#opsactividad_participante)
- **dam** — Gestión de archivos (DAM) sobre la NAS: [almacen](#damalmacen), [archivo](#damarchivo), [archivo_etiqueta](#damarchivo_etiqueta), [archivo_licencia](#damarchivo_licencia), [etiqueta](#dametiqueta), [licencia](#damlicencia)
- **pub** — Campañas, grilla de contenidos y registro de publicaciones: [campana](#pubcampana), [grilla_item](#pubgrilla_item), [publicacion](#pubpublicacion)
- **compras** — Requerimientos de Marketing a Compras/Logística: [ajuste_precio](#comprasajuste_precio), [requerimiento](#comprasrequerimiento), [requerimiento_archivo](#comprasrequerimiento_archivo), [requerimiento_item](#comprasrequerimiento_item)
- **dir** — Directorio de proveedores y talentos: [proveedor](#dirproveedor), [proveedor_contacto](#dirproveedor_contacto), [talento](#dirtalento), [talento_documento](#dirtalento_documento)
- **notif** — Notificaciones internas, push y preferencias: [notificacion](#notifnotificacion), [preferencia](#notifpreferencia), [suscripcion_push](#notifsuscripcion_push)
- **cfg** — Parámetros del sistema y correlativos de códigos: [correlativo](#cfgcorrelativo), [parametro](#cfgparametro)
- **aud** — Auditoría de cambios, eventos de seguridad y funciones comunes: [evento_seguridad](#audevento_seguridad), [registro_cambio](#audregistro_cambio)
- **rep** — Vistas para reportes e indicadores: [v_aprobaciones_terceros](#repv_aprobaciones_terceros), [v_carga_persona](#repv_carga_persona), [v_permisos_vigentes](#repv_permisos_vigentes), [v_reporte_dia](#repv_reporte_dia), [v_rondas_correccion](#repv_rondas_correccion), [v_tiempo_etapa](#repv_tiempo_etapa)

Total: 56 tablas y 6 vistas.

---

## Esquema `seg`
Seguridad: personas, usuarios, roles, permisos, delegaciones y sesiones

### <a id="segdelegacion"></a>Tabla `seg.delegacion`
Un aprobador (ej. Gerencia) autoriza a otra persona a aprobar en su lugar por un periodo

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `titular_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quien delega (ej. Yasica) |
| `delegado_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quien aprueba en su lugar |
| `alcance` | text | No | 'todo'::text |  | todo \| tickets \| piezas |
| `vigente_desde` | date | No | CURRENT_DATE |  | Inicio |
| `vigente_hasta` | date | Sí |  |  | Fin (null = hasta revocar) |
| `motivo` | text | Sí |  |  | Por qué se delega |
| `activo` | boolean | No | true |  | false = revocada |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((alcance = ANY (ARRAY['todo'::text, 'tickets'::text, 'piezas'::text])))`
- `CHECK ((titular_persona_id <> delegado_persona_id))`
- `CHECK (((vigente_hasta IS NULL) OR (vigente_hasta >= vigente_desde)))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="segpermiso"></a>Tabla `seg.permiso`
Acciones que el sistema controla, ej. aprobacion.final

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | modulo.accion |
| `modulo` | text | No |  |  | Módulo al que pertenece |
| `descripcion` | text | No |  |  | Qué permite hacer |

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="segpersona"></a>Tabla `seg.persona`
Personas conocidas por el sistema: equipo, aprobadores, solicitantes frecuentes. Puede no tener usuario (ej. Henry)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombres` | text | No |  |  | Nombres |
| `apellidos` | text | No | ''::text |  | Apellidos |
| `correo` | text | Sí |  |  | Correo corporativo (único, sin distinguir mayúsculas) |
| `telefono` | text | Sí |  |  | Teléfono o anexo |
| `area_id` | bigint | Sí |  | FK → `cat.area.id` | Área a la que pertenece |
| `sede_id` | bigint | Sí |  | FK → `cat.sede.id` | Sede donde trabaja habitualmente |
| `cargo` | text | Sí |  |  | Cargo descriptivo (texto libre). Los permisos NO dependen de esto sino de los roles |
| `es_externo` | boolean | No | false |  | true para personas fuera de la empresa |
| `activo` | boolean | No | true |  | false = ya no está en la empresa; se conserva para el historial |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- Índice único: `seg.persona USING btree (lower(correo)) WHERE (correo IS NOT NULL)`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="segrol"></a>Tabla `seg.rol`
Roles (gerencia, coordinador, líder audiovisual, diseñador, practicante, compras, controller, admin TI)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código usado por la app y las reglas de aprobación |
| `nombre` | text | No |  |  | Nombre visible |
| `descripcion` | text | Sí |  |  | Para qué sirve el rol |
| `es_sistema` | boolean | No | false |  | true = no se puede eliminar desde la interfaz |
| `activo` | boolean | No | true |  | false = no se puede asignar |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="segrol_permiso"></a>Tabla `seg.rol_permiso`
Permisos que otorga cada rol

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `rol_id` | bigint | No |  | PK, FK → `seg.rol.id` | Rol |
| `permiso_id` | bigint | No |  | PK, FK → `seg.permiso.id` | Permiso otorgado |

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="segsesion"></a>Tabla `seg.sesion`
Sesiones activas en servidor (se pueden revocar). No se audita fila a fila

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() | PK | Identificador interno |
| `usuario_id` | bigint | No |  | FK → `seg.usuario.id` | Dueño de la sesión |
| `token_hash` | text | No |  | UQ | SHA-256 del token de la cookie (nunca el token) |
| `creada_en` | timestamp with time zone | No | now() |  | Inicio |
| `expira_en` | timestamp with time zone | No |  |  | Vencimiento |
| `ultimo_uso` | timestamp with time zone | No | now() |  | Última petición |
| `ip` | inet | Sí |  |  | IP de origen |
| `agente` | text | Sí |  |  | Navegador / dispositivo |
| `revocada_en` | timestamp with time zone | Sí |  |  | Cierre de sesión o revocación |

### <a id="segusuario"></a>Tabla `seg.usuario`
Cuenta de acceso: una por persona (no por cargo)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `persona_id` | bigint | No |  | UQ, FK → `seg.persona.id` | Persona dueña de la cuenta |
| `usuario` | text | No |  |  | Nombre de inicio de sesión (único) |
| `hash_contrasena` | text | No |  |  | Hash bcrypt (costo 12, incluye sal). Nunca la contraseña. Se excluye de la auditoría |
| `debe_cambiar_contrasena` | boolean | No | true |  | Obliga a cambiarla en el próximo ingreso |
| `mfa_secreto` | text | Sí |  |  | Secreto TOTP cifrado por la app (2FA opcional). Se excluye de la auditoría |
| `intentos_fallidos` | smallint | No | 0 |  | Intentos fallidos seguidos (se reinicia al entrar) |
| `bloqueado_hasta` | timestamp with time zone | Sí |  |  | Bloqueo temporal por intentos fallidos |
| `ultimo_acceso_en` | timestamp with time zone | Sí |  |  | Último ingreso exitoso |
| `activo` | boolean | No | true |  | false = no puede ingresar |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- Índice único: `seg.usuario USING btree (lower(usuario))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="segusuario_rol"></a>Tabla `seg.usuario_rol`
Asignación de roles a usuarios con vigencia. Permite un coordinador temporal y reasignar sin perder historial

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `usuario_id` | bigint | No |  | FK → `seg.usuario.id` | Usuario |
| `rol_id` | bigint | No |  | FK → `seg.rol.id` | Rol asignado |
| `area_id` | bigint | Sí |  | FK → `cat.area.id` | Si se llena, el rol aplica solo a esa área (ej. líder solo de Audiovisual) |
| `vigente_desde` | date | No | CURRENT_DATE |  | Desde cuándo rige |
| `vigente_hasta` | date | Sí |  |  | Hasta cuándo rige (null = indefinido). Para retirar un rol se cierra la fecha, no se borra |
| `motivo` | text | Sí |  |  | Ej. "Coordinación temporal mientras se contrata coordinador" |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK (((vigente_hasta IS NULL) OR (vigente_hasta >= vigente_desde)))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `cat`
Catálogos editables por el negocio sin tocar código

### <a id="catarea"></a>Tabla `cat.area`
Áreas de la empresa. Marketing tiene subáreas (Diseño gráfico, Producción audiovisual)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código corto único, ej. MKT_DIS |
| `nombre` | text | No |  |  | Nombre visible |
| `area_padre_id` | bigint | Sí |  | FK → `cat.area.id` | Área contenedora (Diseño -> Marketing) |
| `es_marketing` | boolean | No | false |  | true si es Marketing o una de sus subáreas (atiende trabajos) |
| `activo` | boolean | No | true |  | false = ya no se ofrece en formularios; se conserva para el historial |
| `orden` | smallint | No | 0 |  | Orden en listas |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="catcanal"></a>Tabla `cat.canal`
Dónde se publica o entrega: TikTok, Instagram, Facebook, web, impreso, pantallas de sede

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código único |
| `nombre` | text | No |  |  | Nombre visible |
| `tipo` | text | No |  |  | red_social \| web \| mensajeria \| impreso \| pantalla \| otro |
| `activo` | boolean | No | true |  | false = no se ofrece |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['red_social'::text, 'web'::text, 'mensajeria'::text, 'impreso'::text, 'pantalla'::text, 'otro'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="catlugar"></a>Tabla `cat.lugar`
Lugares de grabación o eventos fuera de las sedes. Cualquiera del equipo los agrega

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombre` | text | No |  |  | Nombre del lugar |
| `direccion` | text | Sí |  |  | Dirección |
| `distrito` | text | Sí |  |  | Distrito |
| `sede_id` | bigint | Sí |  | FK → `cat.sede.id` | Si el lugar está dentro de una sede |
| `activo` | boolean | No | true |  | false = no se sugiere en formularios |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="catmotivo"></a>Tabla `cat.motivo`
Motivos estándar de corrección, rechazo y descarte (para reportes). Siempre se puede añadir detalle libre

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `tipo` | text | No |  |  | correccion \| rechazo \| descarte |
| `nombre` | text | No |  |  | Motivo |
| `activo` | boolean | No | true |  | false = no se ofrece |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['correccion'::text, 'rechazo'::text, 'descarte'::text])))`
- Único combinado: `UNIQUE (tipo, nombre)`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="catsede"></a>Tabla `cat.sede`
Sedes de Limablue: 5 de atención, Surquillo (taller) y CEJA (administrativa)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código corto, ej. LIN |
| `nombre` | text | No |  |  |  |
| `tipo` | text | No |  |  | atencion \| taller \| administrativa |
| `direccion` | text | Sí |  |  | Dirección física |
| `activo` | boolean | No | true |  | false = sede cerrada; se conserva para el historial |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['atencion'::text, 'taller'::text, 'administrativa'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="cattipo_actividad"></a>Tabla `cat.tipo_actividad`
Tipos de actividad con horas: reunión, evento, grabación, descarga de material, apoyo, gestión con proveedores

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código único |
| `nombre` | text | No |  |  | Nombre visible |
| `area_id` | bigint | Sí |  | FK → `cat.area.id` | Subárea a la que aplica (null = todas) |
| `requiere_lugar` | boolean | No | false |  | Exige sede o lugar |
| `color` | text | Sí |  |  | Color en el calendario (hex) |
| `activo` | boolean | No | true |  | false = no se ofrece |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="cattipo_pieza"></a>Tabla `cat.tipo_pieza`
Qué se entrega: panel, flyer, post, reel, hoja membretada, etc.

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `area_id` | bigint | No |  | FK → `cat.area.id` | Subárea que la produce (Diseño o Audiovisual) |
| `grupo` | text | No |  |  | impreso \| digital \| presentacion \| formato_area \| video |
| `codigo` | text | No |  | UQ | Código único |
| `nombre` | text | No |  |  | Nombre visible |
| `extensiones_sugeridas` | text[] | No | '{}'::text[] |  | Extensiones habituales del entregable, ej. {ai,pdf}. Sugerencia, no restricción |
| `especificaciones` | jsonb | No | '{}'::jsonb |  | Medidas o specs técnicas, ej. {"ancho":1080,"alto":1920} |
| `activo` | boolean | No | true |  | false = no se ofrece |
| `orden` | smallint | No | 0 |  | Orden en listas |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((grupo = ANY (ARRAY['impreso'::text, 'digital'::text, 'presentacion'::text, 'formato_area'::text, 'video'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="cattipo_requerimiento"></a>Tabla `cat.tipo_requerimiento`
Tipos de pedido a Compras/Logística: compra, ajuste de precio, traslado, movilidad, impresión, orden de servicio

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código único |
| `nombre` | text | No |  |  | Nombre visible |
| `descripcion` | text | Sí |  |  | Cuándo usarlo |
| `activo` | boolean | No | true |  | false = no se ofrece |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `tic`
Tickets: solicitudes de otras áreas a Marketing

### <a id="ticticket"></a>Tabla `tic.ticket`
Solicitud de otra área (o pedido verbal/interno) a Marketing. Se consulta con su código

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No | cfg.siguiente_codigo('TK'::text) | UQ | Código público, ej. TK-2026-00001. El solicitante lo usa para ver el estado |
| `origen` | text | No |  |  | formulario (red interna, sin login) \| verbal (lo registra Marketing, ej. Gerencia) \| interno_marketing (Diseño <-> Audiovisual) |
| `solicitante_nombre` | text | No |  |  | Nombre escrito por el solicitante |
| `solicitante_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Persona del directorio, si se identificó |
| `solicitante_area_id` | bigint | No |  | FK → `cat.area.id` | Área que pide |
| `solicitante_sede_id` | bigint | Sí |  | FK → `cat.sede.id` | Sede (obligatoria para Recepción) |
| `solicitante_contacto` | text | Sí |  |  | Anexo o correo para coordinar (opcional) |
| `titulo` | text | No |  |  | Resumen corto |
| `descripcion` | text | No |  |  | Lo que se solicita |
| `area_destino_id` | bigint | Sí |  | FK → `cat.area.id` | Subárea que lo atiende (Diseño o Audiovisual), definida al aprobar |
| `tipo_pieza_id` | bigint | Sí |  | FK → `cat.tipo_pieza.id` | Pieza solicitada, si se conoce |
| `asignado_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Responsable en Marketing |
| `prioridad` | text | No | 'normal'::text |  | baja \| normal \| alta \| urgente |
| `motivo_urgencia` | text | Sí |  |  | Obligatorio si es urgente |
| `fecha_deseada` | date | Sí |  |  | Fecha que pide el solicitante |
| `plazo_acordado` | date | Sí |  |  | Plazo coordinado con el solicitante (opcional) |
| `estado` | text | No | 'nuevo'::text |  | nuevo \| por_aprobar \| requiere_info \| aprobado \| en_produccion \| por_validar \| cerrado \| rechazado \| duplicado \| cancelado |
| `resultado_cierre` | text | Sí |  |  | conforme \| con_observaciones \| no_conforme \| sin_respuesta |
| `cerrado_en` | timestamp with time zone | Sí |  |  | Fecha de cierre |
| `duplicado_de_id` | bigint | Sí |  | FK → `tic.ticket.id` | Ticket original si es duplicado |
| `confidencial` | boolean | No | false |  | true = solo lo ven gerencia, coordinación, líderes y participantes |
| `ip_origen` | inet | Sí |  |  | IP desde la que se envió el formulario |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |
| `clave_validacion_hash` | text | Sí |  |  | SHA-256 de la clave entregada al solicitante para validar la entrega desde la página del código (la clave nunca se guarda) |

**Reglas:**
- `CHECK ((origen = ANY (ARRAY['formulario'::text, 'verbal'::text, 'interno_marketing'::text])))`
- `CHECK ((prioridad = ANY (ARRAY['baja'::text, 'normal'::text, 'alta'::text, 'urgente'::text])))`
- `CHECK ((estado = ANY (ARRAY['nuevo'::text, 'por_aprobar'::text, 'requiere_info'::text, 'aprobado'::text, 'en_produccion'::text, 'por_validar'::text, 'cerrado'::text, 'rechazado'::text, 'duplicado'::text, 'cancelado'::text])))`
- `CHECK ((resultado_cierre = ANY (ARRAY['conforme'::text, 'con_observaciones'::text, 'no_conforme'::text, 'sin_respuesta'::text])))`
- `CHECK (((prioridad <> 'urgente'::text) OR (motivo_urgencia IS NOT NULL)))`
- `CHECK (((estado <> 'duplicado'::text) OR (duplicado_de_id IS NOT NULL)))`
- `CHECK (((estado <> 'cerrado'::text) OR (resultado_cierre IS NOT NULL)))`
- `CHECK (((duplicado_de_id IS NULL) OR (duplicado_de_id <> id)))`

**Triggers:** `trg_hist_ticket` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="ticticket_archivo"></a>Tabla `tic.ticket_archivo`
Adjuntos del ticket (referencias, logos, textos)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `ticket_id` | bigint | No |  | PK, FK → `tic.ticket.id` | Ticket |
| `archivo_id` | bigint | No |  | PK, FK → `dam.archivo.id` | Archivo |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |

**Triggers:** `trg_auditoria` (fn_auditar)

---

## Esquema `flujo`
Trabajos, etapas, versiones, aprobaciones, comentarios e historial de estados

### <a id="flujoaprobacion"></a>Tabla `flujo.aprobacion`
Decisiones de aprobación sobre tickets o versiones. Solo inserción: no se editan ni borran

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `ticket_id` | bigint | Sí |  | FK → `tic.ticket.id` | Ticket aprobado/rechazado (excluyente con etapa_version_id) |
| `etapa_version_id` | bigint | Sí |  | FK → `flujo.etapa_version.id` | Versión revisada (excluyente con ticket_id) |
| `plantilla_nivel_id` | bigint | Sí |  | FK → `flujo.plantilla_nivel.id` | Nivel de aprobación de la plantilla que se cumple |
| `nivel` | smallint | No | 1 |  | Número de nivel (1 revisión interna, 2 Gerencia) |
| `decision` | text | No |  |  | aprobado \| observado (corregir) \| rechazado (rehacer) |
| `etapa_retorno_id` | bigint | Sí |  | FK → `flujo.trabajo_etapa.id` | Etapa desde la que se rehace (la elige Gerencia al rechazar) |
| `motivo_id` | bigint | Sí |  | FK → `cat.motivo.id` | Motivo estándar (obligatorio motivo o comentario si no se aprueba) |
| `comentario` | text | Sí |  |  | Indicaciones del aprobador |
| `aprobador_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quién decidió (ej. Yasica), aunque no haya usado el sistema |
| `registrado_por` | bigint | No | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que registró la decisión en el sistema |
| `registrado_por_tercero` | boolean | No | false |  | true = la decisión la registró otra persona en nombre del aprobador (se calcula solo) |
| `canal` | text | No | 'sistema'::text |  | Cómo se comunicó la decisión: sistema \| whatsapp \| verbal \| llamada \| correo \| reunion |
| `delegacion_id` | bigint | Sí |  | FK → `seg.delegacion.id` | Delegación vigente bajo la cual se aprobó |
| `evidencia_archivo_id` | bigint | Sí |  | FK → `dam.archivo.id` | Captura del mensaje o audio (opcional) |
| `decidido_en` | timestamp with time zone | No | now() |  | Cuándo se tomó la decisión (puede ser antes que el registro) |
| `registrado_en` | timestamp with time zone | No | now() |  | Cuándo se registró en el sistema |

**Reglas:**
- `CHECK ((decision = ANY (ARRAY['aprobado'::text, 'observado'::text, 'rechazado'::text])))`
- `CHECK ((canal = ANY (ARRAY['sistema'::text, 'whatsapp'::text, 'verbal'::text, 'llamada'::text, 'correo'::text, 'reunion'::text])))`
- `CHECK ((num_nonnulls(ticket_id, etapa_version_id) = 1))`
- `CHECK (((decision = 'aprobado'::text) OR (motivo_id IS NOT NULL) OR (comentario IS NOT NULL)))`
- `CHECK (((etapa_retorno_id IS NULL) OR (decision <> 'aprobado'::text)))`
- `CHECK ((decidido_en <= (registrado_en + '00:05:00'::interval)))`

**Triggers:** `trg_aprobacion_validar` (fn_validar_aprobacion), `trg_aprobacion_inmutable` (fn_solo_insercion), `trg_auditoria` (fn_auditar)

### <a id="flujocomentario"></a>Tabla `flujo.comentario`
Comentarios en tickets, trabajos o versiones (con @menciones y marcas sobre la pieza)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `trabajo_id` | bigint | Sí |  | FK → `flujo.trabajo.id` | Trabajo |
| `ticket_id` | bigint | Sí |  | FK → `tic.ticket.id` | Ticket |
| `etapa_version_id` | bigint | Sí |  | FK → `flujo.etapa_version.id` | Versión comentada |
| `autor_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Autor del equipo |
| `autor_nombre` | text | Sí |  |  | Autor sin cuenta (solicitante desde la página del ticket) |
| `cuerpo` | text | No |  |  | Texto |
| `respuesta_a_id` | bigint | Sí |  | FK → `flujo.comentario.id` | Comentario al que responde |
| `marca_tiempo_seg` | numeric(10,3) | Sí |  |  | Segundo del video comentado |
| `marca_area` | jsonb | Sí |  |  | Zona de la imagen comentada, ej. {"x":0.2,"y":0.4,"w":0.1,"h":0.1} |
| `archivo_id` | bigint | Sí |  | FK → `dam.archivo.id` | Adjunto |
| `editado_en` | timestamp with time zone | Sí |  |  | Última edición |
| `eliminado_en` | timestamp with time zone | Sí |  |  | Borrado lógico |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Reglas:**
- `CHECK ((num_nonnulls(trabajo_id, ticket_id) >= 1))`
- `CHECK ((num_nonnulls(autor_persona_id, autor_nombre) >= 1))`

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="flujoetapa_version"></a>Tabla `flujo.etapa_version`
Versiones (v1, v2...) del entregable de una etapa. Una corrección crea una versión nueva; la anterior se conserva

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `trabajo_etapa_id` | bigint | No |  | FK → `flujo.trabajo_etapa.id` | Etapa del trabajo |
| `numero` | smallint | No |  |  | Número de versión |
| `estado` | text | No | 'borrador'::text |  | borrador (editable) \| enviada (en revisión) \| aprobada (bloqueada) \| observada \| rechazada \| anulada |
| `nivel_pendiente` | smallint | Sí |  |  | Nivel de aprobación que falta (1, 2...). Null si no está en revisión |
| `contenido` | jsonb | Sí |  |  | Contenido del editor (guion) en formato del editor |
| `contenido_texto` | text | Sí |  |  | Texto plano del contenido, para búsqueda |
| `enlace_externo` | text | Sí |  |  | Enlace a Frame.io u otro (opcional, reemplazable mientras no esté aprobada) |
| `notas` | text | Sí |  |  | Notas del autor para el revisor |
| `enviada_en` | timestamp with time zone | Sí |  |  | Envío a revisión |
| `enviada_por` | bigint | Sí |  | FK → `seg.usuario.id` | Autor que la envió |
| `cerrada_en` | timestamp with time zone | Sí |  |  | Aprobación, observación o rechazo final |
| `origen_aprobacion_id` | bigint | Sí |  | FK → `flujo.aprobacion.id` | Decisión (observación/rechazo) que obligó a crear esta versión |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((numero >= 1))`
- `CHECK ((estado = ANY (ARRAY['borrador'::text, 'enviada'::text, 'aprobada'::text, 'observada'::text, 'rechazada'::text, 'anulada'::text])))`
- Único combinado: `UNIQUE (trabajo_etapa_id, numero)`

**Triggers:** `trg_version_bloqueo` (fn_bloquear_version_aprobada), `trg_hist_version` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujoetapa_version_archivo"></a>Tabla `flujo.etapa_version_archivo`
Archivos de cada versión. Una versión aprobada ya no acepta cambios

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `etapa_version_id` | bigint | No |  | PK, FK → `flujo.etapa_version.id` | Versión |
| `archivo_id` | bigint | No |  | PK, FK → `dam.archivo.id` | Archivo |
| `es_principal` | boolean | No | false |  | Archivo principal (el que se previsualiza) |
| `orden` | smallint | No | 0 |  | Orden de presentación |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Triggers:** `trg_version_archivo_bloqueo` (fn_bloquear_archivos_version), `trg_auditoria` (fn_auditar)

### <a id="flujohistorial_estado"></a>Tabla `flujo.historial_estado`
Línea de tiempo de cambios de estado (se llena por trigger). Base de tiempos por etapa y reporte del día

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `entidad` | text | No |  |  | ticket \| trabajo \| trabajo_etapa \| etapa_version \| requerimiento \| grilla_item |
| `entidad_id` | bigint | No |  |  | Id del registro |
| `estado_anterior` | text | Sí |  |  | Estado previo (null al crear) |
| `estado_nuevo` | text | No |  |  | Estado nuevo |
| `usuario_id` | bigint | Sí |  | FK → `seg.usuario.id` | Quién lo cambió |
| `motivo` | text | Sí |  |  | Motivo (SET LOCAL app.motivo) |
| `ocurrido_en` | timestamp with time zone | No | now() |  | Cuándo |

**Reglas:**
- `CHECK ((entidad = ANY (ARRAY['ticket'::text, 'trabajo'::text, 'trabajo_etapa'::text, 'etapa_version'::text, 'requerimiento'::text, 'grilla_item'::text])))`

**Triggers:** `trg_historial_inmutable` (fn_solo_insercion)

### <a id="flujomencion"></a>Tabla `flujo.mencion`
@menciones de un comentario (generan notificación)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `comentario_id` | bigint | No |  | PK, FK → `flujo.comentario.id` | Comentario |
| `persona_id` | bigint | No |  | PK, FK → `seg.persona.id` | Persona mencionada |
| `notificado_en` | timestamp with time zone | Sí |  |  | Cuándo se notificó |

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="flujoplantilla"></a>Tabla `flujo.plantilla`
Definición de un flujo de trabajo (ej. Pieza audiovisual, Pieza gráfica impresa)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código único |
| `nombre` | text | No |  |  | Nombre visible |
| `area_id` | bigint | No |  | FK → `cat.area.id` | Subárea dueña del flujo |
| `grupos_pieza` | text[] | No | '{}'::text[] |  | Grupos de cat.tipo_pieza que usan este flujo por defecto (ej. {impreso}). Al elegir el tipo de pieza se sugiere el flujo |
| `descripcion` | text | Sí |  |  | Cuándo se usa |
| `activo` | boolean | No | true |  | false = no se ofrece para trabajos nuevos |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujoplantilla_etapa"></a>Tabla `flujo.plantilla_etapa`
Etapas de cada flujo, en orden (guion, preproducción, grabación, material, edición, publicación)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `plantilla_id` | bigint | No |  | FK → `flujo.plantilla.id` | Flujo |
| `orden` | smallint | No |  |  | Posición en el flujo |
| `codigo` | text | No |  |  | Código de la etapa, ej. GUION |
| `nombre` | text | No |  |  | Nombre visible |
| `descripcion` | text | Sí |  |  | Qué se hace en la etapa |
| `tipo` | text | No |  |  | produccion (genera versiones) \| registro (fecha, horas, lugar; sin archivo obligatorio) \| publicacion |
| `requiere_archivo` | boolean | No | false |  | Exige al menos un archivo para enviar a revisión |
| `permite_texto` | boolean | No | false |  | Muestra editor de texto (guiones) |
| `permite_enlace` | boolean | No | true |  | Permite enlace externo (Frame.io, Drive) |
| `opcional` | boolean | No | false |  | Se puede omitir |
| `horas_estimadas` | numeric(6,2) | Sí |  |  | Estimación por defecto |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['produccion'::text, 'registro'::text, 'publicacion'::text])))`
- Único combinado: `UNIQUE (plantilla_id, orden)`
- Único combinado: `UNIQUE (plantilla_id, codigo)`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujoplantilla_nivel"></a>Tabla `flujo.plantilla_nivel`
Niveles de aprobación de una etapa (1 = revisión interna, 2 = Gerencia). Una etapa sin niveles avanza sola

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `plantilla_etapa_id` | bigint | No |  | FK → `flujo.plantilla_etapa.id` | Etapa |
| `nivel` | smallint | No |  |  | Orden del nivel (1, 2...) |
| `nombre` | text | No |  |  | Ej. Revisión interna, Aprobación Gerencia, Validación del solicitante |
| `tipo_aprobador` | text | No |  |  | rol (quien tenga el rol) \| solicitante (quien pidió el ticket) |
| `rol_aprobador_id` | bigint | Sí |  | FK → `seg.rol.id` | Rol principal que aprueba (ej. gerencia) |
| `rol_alterno_id` | bigint | Sí |  | FK → `seg.rol.id` | Rol que también puede aprobar para no trabar el flujo (ej. coordinador) |
| `permite_autoaprobacion` | boolean | No | false |  | true = el autor puede aprobar su propio trabajo en este nivel (revisión interna de líderes) |
| `permite_registro_tercero` | boolean | No | true |  | true = el equipo puede registrar la decisión del aprobador en su nombre (con canal y evidencia) |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK (((nivel >= 1) AND (nivel <= 5)))`
- `CHECK ((tipo_aprobador = ANY (ARRAY['rol'::text, 'solicitante'::text])))`
- `CHECK (((tipo_aprobador <> 'rol'::text) OR (rol_aprobador_id IS NOT NULL)))`
- Único combinado: `UNIQUE (plantilla_etapa_id, nivel)`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujotrabajo"></a>Tabla `flujo.trabajo`
Un trabajo o pieza de Marketing (un reel, un panel). Recorre las etapas de su plantilla

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No | cfg.siguiente_codigo('TR'::text) | UQ | Código, ej. TR-2026-00042 (también nombra la carpeta en la NAS) |
| `ticket_id` | bigint | Sí |  | FK → `tic.ticket.id` | Ticket que lo originó (null si es iniciativa propia). Un ticket puede generar varios trabajos |
| `plantilla_id` | bigint | No |  | FK → `flujo.plantilla.id` | Flujo que sigue |
| `area_id` | bigint | No |  | FK → `cat.area.id` | Subárea responsable |
| `tipo_pieza_id` | bigint | Sí |  | FK → `cat.tipo_pieza.id` | Pieza que se entrega |
| `campana_id` | bigint | Sí |  | FK → `pub.campana.id` | Campaña a la que pertenece |
| `titulo` | text | No |  |  | Título |
| `descripcion` | text | Sí |  |  | Descripción / brief |
| `datos` | jsonb | No | '{}'::jsonb |  | Campos propios del tipo de pieza (formulario dinámico), ej. {"medidas":"3x1 m","material":"vinil"} |
| `responsable_persona_id` | bigint | No |  | FK → `seg.persona.id` | Responsable principal |
| `prioridad` | text | No | 'normal'::text |  | baja \| normal \| alta \| urgente |
| `estado` | text | No | 'pendiente'::text |  | pendiente \| en_curso \| en_revision \| por_corregir \| aprobado \| publicado \| entregado \| en_pausa \| descartado |
| `fecha_inicio` | date | Sí |  |  | Inicio real |
| `fecha_compromiso` | date | Sí |  |  | Fecha comprometida |
| `cerrado_en` | timestamp with time zone | Sí |  |  | Fecha de cierre (publicado, entregado o descartado) |
| `usa_ia` | boolean | No | false |  | Se usó IA en la producción |
| `confidencial` | boolean | No | false |  | true = practicantes no lo ven salvo que participen |
| `etapa_actual_id` | bigint | Sí |  | FK → `flujo.trabajo_etapa.id` | Etapa en curso (atajo para listados) |
| `version_final_id` | bigint | Sí |  | FK → `flujo.etapa_version.id` | Versión aprobada final: la única publicable |
| `descarte_motivo_id` | bigint | Sí |  | FK → `cat.motivo.id` | Motivo de descarte |
| `descarte_detalle` | text | Sí |  |  | Detalle del descarte |
| `descartado_en` | timestamp with time zone | Sí |  |  | Fecha de descarte (el trabajo hecho se conserva y cuenta en el historial) |
| `descartado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que lo descartó |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((prioridad = ANY (ARRAY['baja'::text, 'normal'::text, 'alta'::text, 'urgente'::text])))`
- `CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_curso'::text, 'en_revision'::text, 'por_corregir'::text, 'aprobado'::text, 'publicado'::text, 'entregado'::text, 'en_pausa'::text, 'descartado'::text])))`
- `CHECK (((estado <> 'descartado'::text) OR ((descartado_en IS NOT NULL) AND ((descarte_motivo_id IS NOT NULL) OR (descarte_detalle IS NOT NULL)))))`

**Triggers:** `trg_hist_trabajo` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujotrabajo_etapa"></a>Tabla `flujo.trabajo_etapa`
Etapas concretas de un trabajo (copiadas de la plantilla al crearlo)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `trabajo_id` | bigint | No |  | FK → `flujo.trabajo.id` | Trabajo |
| `plantilla_etapa_id` | bigint | No |  | FK → `flujo.plantilla_etapa.id` | Etapa de la plantilla de la que viene |
| `orden` | smallint | No |  |  | Posición |
| `nombre` | text | No |  |  | Nombre (copiado de la plantilla) |
| `estado` | text | No | 'pendiente'::text |  | pendiente \| en_curso \| en_revision \| por_corregir \| aprobada \| omitida \| descartada. Aprobada = bloqueada |
| `responsable_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Quien la ejecuta (puede ser distinto en cada etapa) |
| `iniciado_en` | timestamp with time zone | Sí |  |  | Inicio |
| `terminado_en` | timestamp with time zone | Sí |  |  | Aprobación o cierre |
| `horas_estimadas` | numeric(6,2) | Sí |  |  | Estimación |
| `ciclos` | smallint | No | 0 |  | Veces que se reabrió por corrección o rehacer |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_curso'::text, 'en_revision'::text, 'por_corregir'::text, 'aprobada'::text, 'omitida'::text, 'descartada'::text])))`
- Único combinado: `UNIQUE (trabajo_id, plantilla_etapa_id)`
- Único combinado: `UNIQUE (trabajo_id, orden)`

**Triggers:** `trg_hist_trabajo_etapa` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="flujotrabajo_participante"></a>Tabla `flujo.trabajo_participante`
Personas implicadas en un trabajo (además del responsable)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `trabajo_id` | bigint | No |  | PK, FK → `flujo.trabajo.id` | Trabajo |
| `persona_id` | bigint | No |  | PK, FK → `seg.persona.id` | Persona |
| `rol` | text | No |  | PK | responsable \| implicado \| apoyo \| revisor |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Reglas:**
- `CHECK ((rol = ANY (ARRAY['responsable'::text, 'implicado'::text, 'apoyo'::text, 'revisor'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar)

---

## Esquema `ops`
Actividades con horas: grabaciones, reuniones, eventos, apoyo

### <a id="opsactividad"></a>Tabla `ops.actividad`
Actividades con fecha y horas: grabaciones, reuniones, eventos, descarga de material, apoyo. Alimenta calendario, reporte del día y carga de trabajo

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `tipo_actividad_id` | bigint | No |  | FK → `cat.tipo_actividad.id` | Tipo de actividad |
| `titulo` | text | No |  |  | Título |
| `descripcion` | text | Sí |  |  | Detalle |
| `trabajo_id` | bigint | Sí |  | FK → `flujo.trabajo.id` | Trabajo relacionado (opcional) |
| `trabajo_etapa_id` | bigint | Sí |  | FK → `flujo.trabajo_etapa.id` | Etapa relacionada (ej. la etapa Grabación) |
| `responsable_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quien la realiza / registra |
| `fecha` | date | No |  |  | Fecha |
| `hora_inicio` | time without time zone | Sí |  |  | Hora de inicio |
| `hora_fin` | time without time zone | Sí |  |  | Hora de fin |
| `duracion_min` | integer | Sí |  |  | Duración en minutos (calculada por la app si hay horas) |
| `sede_id` | bigint | Sí |  | FK → `cat.sede.id` | Sede |
| `lugar_id` | bigint | Sí |  | FK → `cat.lugar.id` | Lugar externo registrado |
| `lugar_texto` | text | Sí |  |  | Lugar escrito a mano (no se repite) |
| `estado` | text | No | 'programada'::text |  | programada \| realizada \| cancelada (plan semanal de grabaciones = programadas) |
| `datos` | jsonb | No | '{}'::jsonb |  | Campos propios del tipo (equipos usados, tomas, etc.) |
| `confidencial` | boolean | No | false |  | Oculta a practicantes no participantes |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((duracion_min >= 0))`
- `CHECK ((estado = ANY (ARRAY['programada'::text, 'realizada'::text, 'cancelada'::text])))`
- `CHECK (((hora_fin IS NULL) OR (hora_inicio IS NULL) OR (hora_fin > hora_inicio)))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="opsactividad_participante"></a>Tabla `ops.actividad_participante`
Quiénes participan en la actividad (equipo o talentos)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `actividad_id` | bigint | No |  | FK → `ops.actividad.id` | Actividad |
| `persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Persona del equipo |
| `talento_id` | bigint | Sí |  | FK → `dir.talento.id` | Talento |
| `rol` | text | Sí |  |  | Ej. cámara, sonido, actor principal |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |

**Reglas:**
- `CHECK ((num_nonnulls(persona_id, talento_id) = 1))`
- Índice único: `ops.actividad_participante USING btree (actividad_id, talento_id) WHERE (talento_id IS NOT NULL)`
- Índice único: `ops.actividad_participante USING btree (actividad_id, persona_id) WHERE (persona_id IS NOT NULL)`

**Triggers:** `trg_auditoria` (fn_auditar)

---

## Esquema `dam`
Gestión de archivos (DAM) sobre la NAS

### <a id="damalmacen"></a>Tabla `dam.almacen`
Dónde se guardan físicamente los archivos. Si cambia la NAS, se agrega otro almacén sin tocar los registros

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No |  | UQ | Código, ej. NAS_MKT |
| `nombre` | text | No |  |  | Nombre visible |
| `tipo` | text | No |  |  | nas_smb \| disco_local |
| `ruta_base` | text | No |  |  | Raíz, ej. \\192.168.0.100\mktg\Sistema o \\192.168.0.100\mktg\Material_bruto |
| `activo` | boolean | No | true |  | Almacén donde se escriben los archivos nuevos |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['nas_smb'::text, 'disco_local'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="damarchivo"></a>Tabla `dam.archivo`
Registro de cada archivo guardado en la NAS. La BD guarda la ruta, nunca el binario

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `uuid` | uuid | No | gen_random_uuid() | UQ | Identificador público usado en URLs de descarga/vista |
| `almacen_id` | bigint | No |  | FK → `dam.almacen.id` | Almacén (NAS) donde está |
| `ruta_relativa` | text | No |  |  | Ruta dentro del almacén, ej. 2026/AV/TR-2026-00042_reel-lince/5_EDICION/v2/TR-2026-00042_EDICION_v2_video.mp4 |
| `nombre_original` | text | No |  |  | Nombre con el que se subió |
| `extension` | text | No |  |  | Extensión en minúsculas, ej. psd |
| `mime` | text | Sí |  |  | Tipo MIME detectado |
| `tamano_bytes` | bigint | No |  |  | Tamaño |
| `hash_sha256` | text | Sí |  |  | Huella para detectar duplicados y verificar integridad |
| `ancho_px` | integer | Sí |  |  | Ancho (imágenes y video) |
| `alto_px` | integer | Sí |  |  | Alto (imágenes y video) |
| `duracion_seg` | numeric(10,3) | Sí |  |  | Duración (audio y video) |
| `miniatura_ruta` | text | Sí |  |  | Miniatura generada para listas |
| `proxy_ruta` | text | Sí |  |  | Copia liviana (ej. MP4 720p) para ver en el celular |
| `estado` | text | No | 'subiendo'::text |  | subiendo \| procesando \| disponible \| error \| eliminado |
| `metadatos` | jsonb | No | '{}'::jsonb |  | Metadatos técnicos extra (códec, perfil de color, páginas) |
| `eliminado_en` | timestamp with time zone | Sí |  |  | Borrado lógico: el archivo físico pasa a papelera en la NAS |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tamano_bytes >= 0))`
- `CHECK ((estado = ANY (ARRAY['subiendo'::text, 'procesando'::text, 'disponible'::text, 'error'::text, 'eliminado'::text])))`
- Único combinado: `UNIQUE (almacen_id, ruta_relativa)`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="damarchivo_etiqueta"></a>Tabla `dam.archivo_etiqueta`
Etiquetas de cada archivo

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `archivo_id` | bigint | No |  | PK, FK → `dam.archivo.id` | Archivo |
| `etiqueta_id` | bigint | No |  | PK, FK → `dam.etiqueta.id` | Etiqueta |

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="damarchivo_licencia"></a>Tabla `dam.archivo_licencia`
Qué licencia cubre cada archivo (ej. pista musical usada en un video)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `archivo_id` | bigint | No |  | PK, FK → `dam.archivo.id` | Archivo |
| `licencia_id` | bigint | No |  | FK, PK → `dam.licencia.id` | Licencia |

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="dametiqueta"></a>Tabla `dam.etiqueta`
Etiquetas para buscar archivos

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombre` | text | No |  |  | Texto de la etiqueta |
| `tipo` | text | No | 'libre'::text |  | libre \| tema \| campana \| sede \| producto |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['libre'::text, 'tema'::text, 'campana'::text, 'sede'::text, 'producto'::text])))`
- Único combinado: `UNIQUE (tipo, nombre)`

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="damlicencia"></a>Tabla `dam.licencia`
Licencias de uso (música, bancos de imágenes, tipografías) y su vencimiento

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombre` | text | No |  |  | Nombre de la licencia |
| `tipo` | text | No |  |  | musica \| banco_imagenes \| tipografia \| software \| otro |
| `proveedor` | text | Sí |  |  | Proveedor de la licencia |
| `alcance` | text | Sí |  |  | Dónde se puede usar (redes, TV, impreso) |
| `vence_en` | date | Sí |  |  | Fecha de vencimiento (dispara alerta) |
| `contrato_archivo_id` | bigint | Sí |  | FK → `dam.archivo.id` | Contrato o comprobante |
| `notas` | text | Sí |  |  | Notas |
| `activo` | boolean | No | true |  | false = ya no vigente |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['musica'::text, 'banco_imagenes'::text, 'tipografia'::text, 'software'::text, 'otro'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `pub`
Campañas, grilla de contenidos y registro de publicaciones

### <a id="pubcampana"></a>Tabla `pub.campana`
Campañas que agrupan trabajos, grilla y archivos

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombre` | text | No |  |  | Nombre de la campaña |
| `objetivo` | text | Sí |  |  | Objetivo |
| `fecha_inicio` | date | Sí |  |  | Inicio |
| `fecha_fin` | date | Sí |  |  | Fin |
| `estado` | text | No | 'planificada'::text |  | planificada \| activa \| cerrada \| cancelada |
| `responsable_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Responsable |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((estado = ANY (ARRAY['planificada'::text, 'activa'::text, 'cerrada'::text, 'cancelada'::text])))`
- `CHECK (((fecha_fin IS NULL) OR (fecha_inicio IS NULL) OR (fecha_fin >= fecha_inicio)))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="pubgrilla_item"></a>Tabla `pub.grilla_item`
Grilla de contenidos: qué se publica, en qué red y qué día

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `fecha_programada` | date | No |  |  | Fecha prevista de publicación |
| `canal_id` | bigint | No |  | FK → `cat.canal.id` | Red o canal |
| `tipo_pieza_id` | bigint | Sí |  | FK → `cat.tipo_pieza.id` | Formato (reel, post, historia) |
| `campana_id` | bigint | Sí |  | FK → `pub.campana.id` | Campaña |
| `tema` | text | No |  |  | Tema o idea |
| `copy` | text | Sí |  |  | Texto de la publicación |
| `responsable_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Responsable |
| `trabajo_id` | bigint | Sí |  | FK → `flujo.trabajo.id` | Trabajo que la produce (se vincula al crearlo) |
| `estado` | text | No | 'idea'::text |  | idea \| planificado \| en_produccion \| listo \| publicado \| cancelado |
| `notas` | text | Sí |  |  | Notas |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((estado = ANY (ARRAY['idea'::text, 'planificado'::text, 'en_produccion'::text, 'listo'::text, 'publicado'::text, 'cancelado'::text])))`

**Triggers:** `trg_hist_grilla` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="pubpublicacion"></a>Tabla `pub.publicacion`
Registro de lo publicado, impreso, entregado o instalado, con la versión final usada

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `trabajo_id` | bigint | No |  | FK → `flujo.trabajo.id` | Trabajo |
| `etapa_version_id` | bigint | Sí |  | FK → `flujo.etapa_version.id` | Versión aprobada publicada |
| `archivo_id` | bigint | Sí |  | FK → `dam.archivo.id` | Archivo exacto publicado |
| `canal_id` | bigint | No |  | FK → `cat.canal.id` | Canal |
| `grilla_item_id` | bigint | Sí |  | FK → `pub.grilla_item.id` | Ítem de la grilla que cumple |
| `tipo` | text | No |  |  | publicado (redes/web) \| impreso \| entregado (al área) \| instalado (en sede) |
| `publicado_en` | timestamp with time zone | No |  |  | Fecha y hora |
| `enlace` | text | Sí |  |  | URL de la publicación |
| `cantidad` | integer | Sí |  |  | Cantidad impresa |
| `sede_id` | bigint | Sí |  | FK → `cat.sede.id` | Sede donde se instaló o entregó |
| `notas` | text | Sí |  |  | Notas |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['publicado'::text, 'impreso'::text, 'entregado'::text, 'instalado'::text])))`
- `CHECK ((cantidad > 0))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `compras`
Requerimientos de Marketing a Compras/Logística

### <a id="comprasajuste_precio"></a>Tabla `compras.ajuste_precio`
Ajustes de precio negociados (los hace Compras o Diseño); queda quién y por qué

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `requerimiento_id` | bigint | No |  | FK → `compras.requerimiento.id` | Requerimiento |
| `item_id` | bigint | Sí |  | FK → `compras.requerimiento_item.id` | Artículo ajustado (null = monto total) |
| `precio_anterior` | numeric(12,2) | No |  |  | Precio antes |
| `precio_nuevo` | numeric(12,2) | No |  |  | Precio después |
| `motivo` | text | No |  |  | Motivo del ajuste |
| `realizado_por_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quien negoció el ajuste |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Reglas:**
- `CHECK ((precio_nuevo >= (0)::numeric))`

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="comprasrequerimiento"></a>Tabla `compras.requerimiento`
Pedidos de Marketing a Compras/Logística (Renzo): compras, ajustes de precio, traslados desde Surquillo, choferes para eventos, impresión, OS

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `codigo` | text | No | cfg.siguiente_codigo('RQ'::text) | UQ | Código, ej. RQ-2026-00007 |
| `tipo_id` | bigint | No |  | FK → `cat.tipo_requerimiento.id` | Tipo de requerimiento |
| `titulo` | text | No |  |  | Resumen |
| `descripcion` | text | Sí |  |  | Detalle |
| `solicitante_persona_id` | bigint | No |  | FK → `seg.persona.id` | Quien pide (normalmente Diseño) |
| `responsable_persona_id` | bigint | Sí |  | FK → `seg.persona.id` | Quien atiende en Compras |
| `trabajo_id` | bigint | Sí |  | FK → `flujo.trabajo.id` | Trabajo que lo origina |
| `actividad_id` | bigint | Sí |  | FK → `ops.actividad.id` | Evento o grabación que lo origina (movilidad, traslado) |
| `proveedor_id` | bigint | Sí |  | FK → `dir.proveedor.id` | Proveedor |
| `sede_origen_id` | bigint | Sí |  | FK → `cat.sede.id` | Origen del traslado (ej. Surquillo) |
| `sede_destino_id` | bigint | Sí |  | FK → `cat.sede.id` | Destino del traslado (ej. CEJA) |
| `lugar_id` | bigint | Sí |  | FK → `cat.lugar.id` | Destino fuera de sedes |
| `fecha_requerida` | date | Sí |  |  | Para cuándo se necesita |
| `fecha_programada` | timestamp with time zone | Sí |  |  | Cuándo lo programó Compras (ruta, entrega) |
| `ruta_detalle` | text | Sí |  |  | Ruta o chofer asignado |
| `orden_servicio` | text | Sí |  |  | Número de orden de servicio u orden de compra |
| `moneda` | character(3) | No | 'PEN'::bpchar |  | PEN \| USD |
| `monto_estimado` | numeric(12,2) | Sí |  |  | Monto estimado |
| `monto_final` | numeric(12,2) | Sí |  |  | Monto final pagado |
| `estado` | text | No | 'pendiente'::text |  | pendiente \| en_gestion \| programado \| atendido \| observado \| cancelado |
| `observacion` | text | Sí |  |  | Observación de Compras |
| `atendido_en` | timestamp with time zone | Sí |  |  | Fecha de atención |
| `confidencial` | boolean | No | false |  | Restringe la visibilidad |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((monto_estimado >= (0)::numeric))`
- `CHECK ((monto_final >= (0)::numeric))`
- `CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_gestion'::text, 'programado'::text, 'atendido'::text, 'observado'::text, 'cancelado'::text])))`

**Triggers:** `trg_hist_requerimiento` (fn_historial_estado), `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="comprasrequerimiento_archivo"></a>Tabla `compras.requerimiento_archivo`
Adjuntos: cotizaciones, comprobantes, artes para impresión

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `requerimiento_id` | bigint | No |  | PK, FK → `compras.requerimiento.id` | Requerimiento |
| `archivo_id` | bigint | No |  | PK, FK → `dam.archivo.id` | Archivo |
| `tipo` | text | No | 'adjunto'::text |  | adjunto \| cotizacion \| comprobante \| arte_impresion |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['adjunto'::text, 'cotizacion'::text, 'comprobante'::text, 'arte_impresion'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="comprasrequerimiento_item"></a>Tabla `compras.requerimiento_item`
Artículos de un requerimiento de compra

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `requerimiento_id` | bigint | No |  | FK → `compras.requerimiento.id` | Requerimiento |
| `descripcion` | text | No |  |  | Artículo |
| `cantidad` | numeric(12,2) | No | 1 |  | Cantidad |
| `unidad` | text | No | 'und'::text |  | Unidad (und, m2, millar) |
| `precio_unitario` | numeric(12,2) | Sí |  |  | Precio unitario vigente |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((cantidad > (0)::numeric))`
- `CHECK ((precio_unitario >= (0)::numeric))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `dir`
Directorio de proveedores y talentos

### <a id="dirproveedor"></a>Tabla `dir.proveedor`
Proveedores (imprentas, viniles, merchandising, equipos)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `ruc` | character(11) | Sí |  | UQ | RUC de 11 dígitos |
| `razon_social` | text | No |  |  | Razón social |
| `nombre_comercial` | text | Sí |  |  | Nombre comercial |
| `rubro` | text | Sí |  |  | Rubro (imprenta, vinil, etc.) |
| `telefono` | text | Sí |  |  | Teléfono |
| `correo` | text | Sí |  |  | Correo |
| `direccion` | text | Sí |  |  | Dirección |
| `notas` | text | Sí |  |  | Notas (tiempos, calidad, condiciones) |
| `activo` | boolean | No | true |  | false = ya no se trabaja con él |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK (((ruc IS NULL) OR (ruc ~ '^[0-9]{11}$'::text)))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="dirproveedor_contacto"></a>Tabla `dir.proveedor_contacto`
Personas de contacto de cada proveedor

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `proveedor_id` | bigint | No |  | FK → `dir.proveedor.id` | Proveedor |
| `nombre` | text | No |  |  | Nombre |
| `cargo` | text | Sí |  |  | Cargo |
| `telefono` | text | Sí |  |  | Teléfono |
| `correo` | text | Sí |  |  | Correo |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="dirtalento"></a>Tabla `dir.talento`
Actores, modelos, influencers. Datos personales: acceso restringido (permiso talento.ver_sensible, Ley 29733). NO registrar pacientes

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `nombres` | text | No |  |  | Nombres |
| `apellidos` | text | No | ''::text |  | Apellidos |
| `tipo` | text | No |  |  | actor \| modelo \| influencer \| locutor \| colaborador_interno \| otro |
| `documento_tipo` | text | Sí |  |  | DNI \| CE \| PASAPORTE (dato sensible) |
| `documento_numero` | text | Sí |  |  | Número de documento (dato sensible, solo con permiso) |
| `telefono` | text | Sí |  |  | Teléfono (dato sensible) |
| `correo` | text | Sí |  |  | Correo |
| `redes` | jsonb | No | '{}'::jsonb |  | Redes sociales, ej. {"instagram":"@x"} |
| `autoriza_uso_imagen` | boolean | No | false |  | Firmó autorización de uso de imagen |
| `autorizacion_vence_en` | date | Sí |  |  | Vencimiento de la autorización (dispara alerta) |
| `notas` | text | Sí |  |  | Notas |
| `activo` | boolean | No | true |  | false = ya no se convoca |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Fecha y hora del último cambio |
| `actualizado_por` | bigint | Sí |  | FK → `seg.usuario.id` | Usuario que hizo el último cambio |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['actor'::text, 'modelo'::text, 'influencer'::text, 'locutor'::text, 'colaborador_interno'::text, 'otro'::text])))`
- `CHECK ((documento_tipo = ANY (ARRAY['DNI'::text, 'CE'::text, 'PASAPORTE'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

### <a id="dirtalento_documento"></a>Tabla `dir.talento_documento`
Documentos del talento (autorización de imagen, contrato)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `talento_id` | bigint | No |  | FK → `dir.talento.id` | Talento |
| `archivo_id` | bigint | No |  | FK → `dam.archivo.id` | Archivo en la NAS |
| `tipo` | text | No |  |  | autorizacion_imagen \| contrato \| documento_identidad \| otro |
| `vence_en` | date | Sí |  |  | Vencimiento |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `creado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que creó el registro |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['autorizacion_imagen'::text, 'contrato'::text, 'documento_identidad'::text, 'otro'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar)

---

## Esquema `notif`
Notificaciones internas, push y preferencias

### <a id="notifnotificacion"></a>Tabla `notif.notificacion`
Avisos a cada persona (campana en la app, push y correo). No se audita fila a fila

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `persona_id` | bigint | No |  | FK → `seg.persona.id` | Destinatario |
| `tipo` | text | No |  |  | Tipo de aviso |
| `titulo` | text | No |  |  | Título |
| `cuerpo` | text | Sí |  |  | Texto |
| `enlace` | text | Sí |  |  | Ruta dentro de la app |
| `entidad` | text | Sí |  |  | Entidad relacionada (trabajo, ticket...) |
| `entidad_id` | bigint | Sí |  |  | Id de la entidad |
| `leida_en` | timestamp with time zone | Sí |  |  | Lectura |
| `enviada_push_en` | timestamp with time zone | Sí |  |  | Envío push |
| `enviada_correo_en` | timestamp with time zone | Sí |  |  | Envío por correo |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['aprobacion_pendiente'::text, 'aprobado'::text, 'correccion'::text, 'rechazo'::text, 'mencion'::text, 'asignacion'::text, 'atraso'::text, 'ticket_nuevo'::text, 'requerimiento'::text, 'vencimiento'::text])))`

### <a id="notifpreferencia"></a>Tabla `notif.preferencia`
Qué avisos quiere recibir cada persona y por qué canal

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `persona_id` | bigint | No |  | PK, FK → `seg.persona.id` | Persona |
| `tipo` | text | No |  | PK | Tipo de aviso |
| `canal` | text | No |  | PK | app \| push \| correo |
| `activo` | boolean | No | true |  | Recibir o no |

**Reglas:**
- `CHECK ((canal = ANY (ARRAY['app'::text, 'push'::text, 'correo'::text])))`

**Triggers:** `trg_auditoria` (fn_auditar)

### <a id="notifsuscripcion_push"></a>Tabla `notif.suscripcion_push`
Dispositivos suscritos a notificaciones push (PWA)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `persona_id` | bigint | No |  | FK → `seg.persona.id` | Dueño |
| `endpoint` | text | No |  | UQ | Endpoint del navegador |
| `p256dh` | text | No |  |  | Llave pública del dispositivo |
| `auth_clave` | text | No |  |  | Secreto de autenticación del dispositivo |
| `agente` | text | Sí |  |  | Navegador / dispositivo |
| `creado_en` | timestamp with time zone | No | now() |  | Fecha y hora de creación |
| `ultimo_ok_en` | timestamp with time zone | Sí |  |  | Último envío exitoso |

**Triggers:** `trg_auditoria` (fn_auditar)

---

## Esquema `cfg`
Parámetros del sistema y correlativos de códigos

### <a id="cfgcorrelativo"></a>Tabla `cfg.correlativo`
Último número usado por prefijo y año para códigos legibles

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `prefijo` | text | No |  | PK | TK = ticket, TR = trabajo, RQ = requerimiento a Compras |
| `anio` | smallint | No |  | PK | Año del correlativo (se reinicia cada año) |
| `ultimo` | integer | No | 0 |  | Último número entregado |

**Reglas:**
- `CHECK ((ultimo >= 0))`

### <a id="cfgparametro"></a>Tabla `cfg.parametro`
Parámetros configurables del sistema (reglas que cambian sin desplegar código)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `clave` | text | No |  | PK | Nombre del parámetro, ej. ticket.requiere_aprobacion |
| `valor` | jsonb | No |  |  | Valor en JSON (número, texto, lista u objeto) |
| `descripcion` | text | No |  |  | Qué controla el parámetro |
| `actualizado_en` | timestamp with time zone | No | now() |  | Última modificación |
| `actualizado_por` | bigint | Sí | aud.usuario_actual() | FK → `seg.usuario.id` | Usuario que lo modificó |

**Triggers:** `trg_auditoria` (fn_auditar), `trg_sello` (fn_sello_actualizado)

---

## Esquema `aud`
Auditoría de cambios, eventos de seguridad y funciones comunes

### <a id="audevento_seguridad"></a>Tabla `aud.evento_seguridad`
Eventos de seguridad: ingresos, fallos, bloqueos, cambios de rol, descargas. Solo inserción

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `usuario_id` | bigint | Sí |  |  | Usuario (si se identificó) |
| `usuario_intentado` | text | Sí |  |  | Usuario escrito en un intento fallido |
| `tipo` | text | No |  |  | Tipo de evento |
| `ip` | inet | Sí |  |  | IP de origen |
| `agente` | text | Sí |  |  | Navegador / dispositivo |
| `detalle` | jsonb | No | '{}'::jsonb |  | Datos adicionales |
| `ocurrido_en` | timestamp with time zone | No | now() |  | Cuándo |

**Reglas:**
- `CHECK ((tipo = ANY (ARRAY['login_ok'::text, 'login_fallido'::text, 'logout'::text, 'bloqueo'::text, 'desbloqueo'::text, 'cambio_contrasena'::text, 'reseteo_contrasena'::text, 'rol_asignado'::text, 'rol_retirado'::text, 'acceso_denegado'::text, 'descarga_archivo'::text, 'exportacion'::text])))`

**Triggers:** `trg_evseg_inmutable` (fn_solo_insercion)

### <a id="audregistro_cambio"></a>Tabla `aud.registro_cambio`
Bitácora automática de cada INSERT/UPDATE/DELETE: antes, después, quién y desde dónde. Solo inserción

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | No | identity | PK | Identificador interno |
| `esquema` | text | No |  |  | Esquema de la tabla |
| `tabla` | text | No |  |  | Tabla |
| `registro_id` | text | Sí |  |  | Id del registro afectado (texto) |
| `operacion` | character(1) | No |  |  | I = alta, U = cambio, D = baja |
| `datos_antes` | jsonb | Sí |  |  | Fila antes del cambio (sin columnas secretas) |
| `datos_despues` | jsonb | Sí |  |  | Fila después del cambio (sin columnas secretas) |
| `campos_cambiados` | text[] | Sí |  |  | Columnas que cambiaron (solo U) |
| `usuario_id` | bigint | Sí |  |  | Usuario de la app (app.usuario_id) |
| `ip` | inet | Sí |  |  | IP del cliente (app.ip) |
| `transaccion_id` | bigint | No | txid_current() |  | Transacción: agrupa cambios hechos en una sola acción |
| `ocurrido_en` | timestamp with time zone | No | now() |  | Cuándo |

**Reglas:**
- `CHECK ((operacion = ANY (ARRAY['I'::bpchar, 'U'::bpchar, 'D'::bpchar])))`

**Triggers:** `trg_regcambio_inmutable` (fn_solo_insercion)

---

## Esquema `rep`
Vistas para reportes e indicadores

### <a id="repv_aprobaciones_terceros"></a>Vista `rep.v_aprobaciones_terceros`
Decisiones registradas en nombre de otro (ej. aprobaciones de Gerencia por WhatsApp), para control del controller

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | Sí |  |  | Identificador interno |
| `decidido_en` | timestamp with time zone | Sí |  |  |  |
| `registrado_en` | timestamp with time zone | Sí |  |  |  |
| `decision` | text | Sí |  |  |  |
| `canal` | text | Sí |  |  |  |
| `aprobador` | text | Sí |  |  |  |
| `registrado_por` | text | Sí |  |  |  |
| `referencia` | text | Sí |  |  |  |
| `tiene_evidencia` | boolean | Sí |  |  |  |

### <a id="repv_carga_persona"></a>Vista `rep.v_carga_persona`
Carga de trabajo abierta por persona

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `persona_id` | bigint | Sí |  |  |  |
| `persona` | text | Sí |  |  |  |
| `etapas_activas` | bigint | Sí |  |  |  |
| `por_corregir` | bigint | Sí |  |  |  |
| `en_revision` | bigint | Sí |  |  |  |
| `horas_estimadas_pendientes` | numeric | Sí |  |  |  |

### <a id="repv_permisos_vigentes"></a>Vista `rep.v_permisos_vigentes`
Permisos efectivos hoy por usuario (la app consulta esta vista para autorizar)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `usuario_id` | bigint | Sí |  |  |  |
| `persona_id` | bigint | Sí |  |  |  |
| `rol` | text | Sí |  |  |  |
| `area_id` | bigint | Sí |  |  |  |
| `permiso` | text | Sí |  |  |  |

### <a id="repv_reporte_dia"></a>Vista `rep.v_reporte_dia`
Lo hecho cada día (filtrar por fecha = hoy): cambios de estado y actividades realizadas. Corrige el error de v3 que usaba la fecha fin

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `fecha` | date | Sí |  |  |  |
| `tipo` | text | Sí |  |  |  |
| `entidad` | text | Sí |  |  |  |
| `entidad_id` | bigint | Sí |  |  |  |
| `estado_anterior` | text | Sí |  |  |  |
| `estado_nuevo` | text | Sí |  |  |  |
| `persona_id` | bigint | Sí |  |  |  |
| `ocurrido_en` | timestamp with time zone | Sí |  |  |  |
| `duracion_min` | integer | Sí |  |  |  |

### <a id="repv_rondas_correccion"></a>Vista `rep.v_rondas_correccion`
Versiones y rondas de corrección por etapa (se presenta como historial, no como falta)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `trabajo_id` | bigint | Sí |  |  |  |
| `codigo` | text | Sí |  |  |  |
| `titulo` | text | Sí |  |  |  |
| `etapa` | text | Sí |  |  |  |
| `versiones` | bigint | Sí |  |  |  |
| `observadas` | bigint | Sí |  |  |  |
| `rechazadas` | bigint | Sí |  |  |  |
| `ciclos` | smallint | Sí |  |  |  |

### <a id="repv_tiempo_etapa"></a>Vista `rep.v_tiempo_etapa`
Cuánto tiempo pasó cada etapa en cada estado (cuellos de botella: estado en_revision)

| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |
|---|---|---|---|---|---|
| `trabajo_etapa_id` | bigint | Sí |  |  |  |
| `trabajo` | text | Sí |  |  |  |
| `etapa` | text | Sí |  |  |  |
| `estado` | text | Sí |  |  |  |
| `desde` | timestamp with time zone | Sí |  |  |  |
| `hasta` | timestamp with time zone | Sí |  |  |  |
| `duracion` | interval | Sí |  |  |  |
