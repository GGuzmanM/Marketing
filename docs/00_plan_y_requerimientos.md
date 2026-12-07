# Sistema de Marketing Limablue — Plan, módulos y requerimientos

**Versión:** borrador 1 · 30-nov-2026
**Preparado por:** TI
**Aprobación:** Controller
**Reemplaza a:** Universo Limablue v3 (Vercel + Neon). Se empieza desde cero, sin migrar datos de la v3.

| Archivo | Contenido |
|---|---|
| `00_plan_y_requerimientos.md` | Este documento |
| `01_esquema.sql` | Base de datos completa (PostgreSQL 16+), con auditoría |
| `02_datos_iniciales.sql` | Roles, permisos, áreas, sedes, piezas, flujos |
| `03_diccionario_datos.md` | Diccionario de datos (generado desde la BD) |
| `04_diagrama.dbml` | Diagrama: pegar en dbdiagram.io |
| `herramientas/` | Scripts que prueban el SQL y regeneran el diccionario |

---

## 1. Objetivo y alcance

**Objetivo.** El sistema da trazabilidad completa al trabajo de Marketing, desde la solicitud hasta la publicación:
- quién pidió;
- quién hizo;
- cuántas versiones hubo;
- quién aprobó y por qué canal;
- dónde está el archivo final.

Todo queda en la NAS y se puede consultar desde el celular.

**Dentro de la primera versión (MVP)**
- Tickets
- Trabajos con flujos por etapas y versiones
- Aprobaciones con salida cuando Gerencia no entra al sistema
- Archivos en la NAS con vista previa
- Calendario y actividades con horas
- Requerimientos a Compras
- Notificaciones
- Reportes básicos
- Auditoría

**Fuera de la primera versión.** Paid Media, Contable, KPIs del coordinador, Funnel y Ruta del Lead, Biomecánica, Oficina IA, Universo, Dashboard en vivo e Inventario. Se evalúan con el nuevo coordinador; el modelo permite agregarlos como módulos nuevos. De la Oficina IA solo se rescatan sus personajes, como apoyo visual de las pantallas (RNF-13); el módulo en sí sigue fuera.

---

## 2. Actores y roles

Los permisos dependen del **rol asignado a la persona**, no del cargo. Un rol se puede asignar por un periodo; por ejemplo, Mayra tiene el rol de coordinadora hasta que llegue la persona contratada.

| Rol | Quién hoy | Qué hace |
|---|---|---|
| Gerencia | Yasica | Aprobación final de piezas y tickets. Ve todo. Casi no entra al sistema |
| Coordinación | Mayra (temporal) | Aprueba tickets y puede aprobar en lugar de Gerencia para no trabar el trabajo |
| Líder audiovisual | Lizet, Sebastián | Revisión interna de Audiovisual (incluido su propio trabajo) y supervisión de practicantes |
| Diseño gráfico | Mayra | Piezas gráficas y requerimientos a Compras |
| Realizador audiovisual | Lizet, Sebastián | Producción audiovisual |
| Practicante | Mateo, Verónica, Diego | Producción; ve todo el trabajo del equipo excepto lo confidencial |
| Compras / Logística | Renzo | Solo su bandeja de requerimientos |
| Controller | Controller | Solo lectura de todo, reportes y auditoría |
| Administrador TI | TI | Usuarios, catálogos, respaldos |
| Solicitante (sin cuenta) | Cualquier área | Crea un ticket desde la red interna y consulta su estado con el código |
| Gerencia verbal (sin cuenta) | Henry | Pide de palabra; el equipo registra el ticket como "verbal" |

---

## 3. Módulos

| # | Módulo | Contenido | Fase |
|---|---|---|---|
| M1 | Seguridad y usuarios | Cuentas por persona, roles con vigencia, permisos, delegaciones, sesiones, 2FA opcional | 1 |
| M2 | Catálogos | Áreas, sedes, lugares, tipos de pieza, canales, tipos de actividad, motivos, plantillas de flujo | 1 |
| M3 | Tickets | Formulario interno sin login, código de seguimiento, aprobación, triaje, validación y cierre | 1 |
| M4 | Trabajos y flujos | Trabajos creados desde plantillas, etapas, versiones, editor de guion, descarte con motivo | 2 |
| M5 | Revisión y aprobación | Niveles por etapa, registro en nombre de Gerencia, retorno a una etapa, comentarios y menciones | 2 |
| M6 | Archivos (DAM sobre la NAS) | Subida de cualquier formato, carpetas automáticas, miniaturas, copia liviana de video, etiquetas, versión final | 3 |
| M7 | Actividades y calendario | Grabaciones, reuniones, eventos y descarga de material con horas; plan semanal | 3 |
| M8 | Vistas y notificaciones | Lista, tablero y calendario con filtros; contadores; reporte del día; avisos en la app, push y correo | 4 |
| M9 | Compras / Logística | Requerimientos a Renzo: compras, ajustes de precio, traslados, movilidad, impresión, OS | 4 |
| M10 | Planificación y publicación | Campañas, grilla de contenidos, registro de lo publicado, impreso o instalado | 5 |
| M11 | Directorio | Proveedores con contactos; talentos con autorizaciones (datos sensibles restringidos) | 5 |
| M12 | Reportes y auditoría | Carga por persona, tiempo por etapa, rondas de corrección, aprobaciones por terceros, bitácora | 4–5 |

---

## 4. Reglas de negocio clave

**RN-01. Aprobación de tickets.** Puede aprobar Gerencia **o** Coordinación; basta cualquiera de las dos. Yasica ve todos los tickets. La regla se apaga con el parámetro `ticket.requiere_aprobacion`.

**RN-02. Avance automático.** Una etapa sin niveles de aprobación avanza sola al terminarse. Una etapa con niveles avanza cuando se aprueba el último nivel.

**RN-03. Bloqueo.** Una versión aprobada **no se puede modificar**. Lo garantiza la base de datos, no solo la pantalla.

**RN-04. Rehacer.** Al observar o rechazar, el aprobador elige **desde qué etapa se rehace**:
- se crea una versión nueva (v2, v3…) en esa etapa;
- las versiones anteriores se conservan para siempre;
- el contador de ciclos de la etapa sube en uno;
- en Audiovisual, si el producto final no convence, Gerencia puede mandar a **rehacer todo desde el guion**: el trabajo vuelve a la primera etapa y cada etapa genera una versión nueva.

**RN-05. Motivo obligatorio.** Toda observación o rechazo lleva un motivo del catálogo o un comentario.

**RN-06. Salida cuando Gerencia no entra al sistema.** Hay tres caminos:
1. **Registro en su nombre.** Un líder o la coordinadora registra la decisión de Yasica indicando el canal (WhatsApp, verbal, llamada, correo o reunión). Puede adjuntar una captura como evidencia, opcional. Queda marcado como "registrado por tercero" y aparece en el reporte del controller.
2. **Rol alterno.** Coordinación puede aprobar directamente en los niveles de Gerencia.
3. **Delegación.** Yasica delega formalmente en alguien por un periodo.

**RN-07. Autoaprobación.**
- En revisión interna, el líder **sí** puede aprobar su propio trabajo.
- En el nivel de Gerencia, **nadie** aprueba su propio trabajo. Lo bloquea la base de datos.

**RN-08. Diseño.** Diseño gráfico tiene flujos propios, separados de Audiovisual: pieza digital (Diseño → Publicación o entrega), pieza impresa (Diseño → Impresión vía Compras → Entrega o instalación) y formato para áreas (Diseño → Entrega de editables). En los tres valida el solicitante. Si lo hace de palabra, Diseño registra su conformidad con el canal. Gerencia ve todo, pero no tiene que aprobar. Gestión con proveedores, reuniones, activaciones y apoyo a grabaciones se registran como actividades con horas, no como flujos.

**RN-09. Descarte.** Un trabajo descartado se conserva con su motivo y **cuenta en el historial** de la persona. En los reportes se presenta como dato neutral, no como falta.

**RN-10. Confidencial.** Tickets, trabajos y actividades marcados como confidenciales no los ven los practicantes, salvo que participen.

**RN-11. Audiovisual.** Todas sus etapas son obligatorias: Guion → Preproducción → Grabación → Material → Edición → Publicación. Grabación y material son etapas de tipo registro: fecha, horas, sede o lugar y participantes, **sin archivo obligatorio**.

**RN-12. Uso de IA.** No es un tipo de trabajo. Es una casilla "usa IA" en cualquier trabajo.

**RN-13. Datos de pacientes.** No se registran pacientes. Los formatos para áreas (receta, descanso médico, consentimiento) se guardan solo como plantillas en blanco. Ley 29733.

**RN-14. Publicación.** Quien produjo la pieza registra la publicación con canal, enlace y versión final. En impresos el registro es "impreso", "entregado" o "instalado". Pendiente de validar con el equipo.

---

## 5. Requerimientos funcionales

Prioridad: **D** = Debe (MVP) · **Db** = Debería · **P** = Podría.

### M1 Seguridad y usuarios
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-01 | Una cuenta por persona con usuario y contraseña (hash bcrypt) | D |
| RF-02 | Roles asignables y reasignables con fecha de inicio y fin, sin perder historial | D |
| RF-03 | Menú y acciones según los permisos del rol | D |
| RF-04 | Bloqueo temporal tras 5 intentos fallidos y registro de eventos de seguridad | D |
| RF-05 | Sesiones en servidor, revocables. La de Gerencia en el celular dura 30 días | D |
| RF-06 | Delegación de aprobación por periodo | Db |
| RF-07 | Verificación en dos pasos (TOTP) para administradores y Gerencia | Db |

### M2 Catálogos
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-08 | CRUD de áreas, sedes, lugares, tipos de pieza, canales, tipos de actividad y motivos, sin tocar código | D |
| RF-09 | Plantillas de flujo editables: etapas, orden, niveles de aprobación y roles | D |
| RF-10 | Lugares de evento que cualquiera del equipo puede agregar | D |

### M3 Tickets
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-11 | Formulario sin login, accesible solo desde la red interna: nombre, área, sede si es Recepción, descripción y adjuntos | D |
| RF-12 | Código de seguimiento (TK-2026-00001) y página para consultar el estado con ese código | D |
| RF-13 | Registro de tickets verbales (ej. Henry o Gerencia) e internos entre Diseño y Audiovisual | D |
| RF-14 | Aprobación o rechazo por Gerencia o Coordinación (RN-01) | D |
| RF-15 | Triaje: asignar subárea y responsable, marcar duplicado o "requiere información" | D |
| RF-16 | Prioridad, con motivo obligatorio si es urgente; plazo acordado opcional | D |
| RF-17 | Validación del solicitante (conforme, con observaciones o no conforme) desde la página del código, o registrada por Marketing | D |
| RF-18 | Un ticket puede generar varios trabajos | D |
| RF-19 | Protección del formulario: límite de envíos por IP y campo trampa anti-bots | D |

### M4 Trabajos y flujos
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-20 | Crear un trabajo desde una plantilla; sus etapas se copian | D |
| RF-21 | Formulario dinámico según tipo de pieza (medidas, material, duración…) | D |
| RF-22 | Responsable por trabajo y por etapa. Un trabajo puede hacerse entre varias personas: el equipo se elige al crearlo o después, todos lo ven entre sus trabajos y pueden avanzarlo | D |
| RF-23 | Versiones por etapa (v1, v2…) con archivos, texto y enlace externo (Frame.io) | D |
| RF-24 | Editor de guion dentro del sistema, con versiones y búsqueda | D |
| RF-25 | Editar libremente mientras la versión no está aprobada; bloqueo al aprobarse (RN-03) | D |
| RF-26 | Descartar con motivo, conservando el trabajo (RN-09) | D |
| RF-27 | Casilla "usa IA" y marca de confidencial | D |
| RF-28 | Pausar y reanudar un trabajo | Db |

### M5 Revisión y aprobación
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-29 | Enviar una versión a revisión y notificar a los aprobadores del nivel | D |
| RF-30 | Aprobar, observar o rechazar con motivo; elegir la etapa de retorno (RN-04 y RN-05) | D |
| RF-31 | Registrar la decisión de Gerencia en su nombre, con canal y evidencia (RN-06) | D |
| RF-32 | Vista para Gerencia en el celular: pendientes con vista previa y botones Aprobar / Observar | D |
| RF-33 | Historial de decisiones por trabajo (quién, qué, cuándo, por qué canal) | D |
| RF-34 | Comentarios con @menciones | Db |
| RF-35 | Comentarios en un segundo del video o sobre una zona de la imagen | P |

### M6 Archivos (DAM sobre la NAS)
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-36 | Subir cualquier formato (PSD, AI, PDF, JPG, PNG, DOCX, XLSX, MP4, MOV…), hasta 8 GB por archivo, con subida reanudable | D |
| RF-37 | Guardado automático en la NAS: `Sistema\{año}\{área}\{código}_{título}\{n}_{etapa}\v{n}\` (ver 7.3) | D |
| RF-38 | Miniaturas de imágenes y PDF; copia liviana de video (720p) para verlo en el celular | D |
| RF-39 | Marcar la versión final aprobada como la única publicable | Db |
| RF-40 | Detección de duplicados por huella (SHA-256) | Db |
| RF-41 | Etiquetas y buscador de archivos | Db |
| RF-42 | Licencias (música, bancos, tipografías) con alerta de vencimiento | P |

### M7 Actividades y calendario
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-43 | Registrar actividades con horas: grabación, reunión, evento, descarga de material, apoyo, gestión con proveedores | D |
| RF-44 | Sede, lugar registrado o lugar escrito a mano; participantes del equipo y talentos | D |
| RF-45 | Plan semanal de grabaciones (actividades programadas) | Db |

### M8 Vistas y notificaciones
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-46 | Filtros por día, semana, mes, estado, persona, área y sede; terminados plegados; orden por fecha | D |
| RF-47 | Contadores por estado | D |
| RF-48 | Reporte del día con lo hecho hoy (cambios de estado y actividades realizadas) | D |
| RF-49 | Calendario con colores por tipo, igual para todos | D |
| RF-50 | Avisos en la app y push: aprobación pendiente, aprobado, corrección, rechazo, mención, asignación, atraso, ticket nuevo | D |
| RF-51 | Avisos por correo corporativo | Db |
| RF-52 | Vista de tablero (kanban) además de lista y calendario | Db |

### M9 Compras / Logística
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-53 | Crear requerimientos (compra, ajuste de precio, traslado, movilidad, impresión, OS) vinculados al trabajo o evento | D |
| RF-54 | Bandeja simple para Renzo: Pendiente → En gestión → Programado → Atendido, más Observado | D |
| RF-55 | Ítems con cantidad y precio; ajustes de precio con quién y por qué | Db |
| RF-56 | Adjuntar cotizaciones, comprobantes y artes para impresión | D |

### M10 Planificación y publicación
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-57 | Registro de lo publicado, impreso, entregado o instalado, con canal, enlace y versión final | D |
| RF-58 | Grilla de contenidos por red y fecha, vinculable a trabajos | Db |
| RF-59 | Campañas que agrupan trabajos, grilla y archivos | Db |

### M11 Directorio
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-60 | Proveedores con contactos | Db |
| RF-61 | Talentos con autorización de imagen, documentos y participaciones; datos sensibles solo con permiso | Db |

### M12 Reportes y auditoría
| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-62 | Carga de trabajo por persona | Db |
| RF-63 | Tiempo por etapa y cuellos de botella | Db |
| RF-64 | Rondas de corrección y descartados por persona y área | Db |
| RF-65 | Pedidos por área solicitante, sede y tipo de pieza | Db |
| RF-66 | Reporte de aprobaciones registradas por terceros | D |
| RF-67 | Consulta de auditoría por registro, usuario y fecha | D |
| RF-68 | Exportar reportes a Excel | Db |

---

## 6. Requerimientos no funcionales

| ID | Categoría | Requerimiento |
|---|---|---|
| RNF-01 | Hospedaje | In house, en una PC dedicada como servidor en la red de CEJA, con UPS. Base de datos en SSD y archivos en la NAS `\\192.168.0.100\mktg` |
| RNF-02 | Acceso | Tickets y uso diario solo desde la red interna (todas las sedes). Acceso externo solo para Gerencia, por túnel con verificación o por VPN. Ningún puerto de la base de datos expuesto |
| RNF-03 | Seguridad | HTTPS siempre; contraseñas con bcrypt; sesiones revocables; límite de intentos persistido en la BD, no en memoria; secretos fuera del código; usuario de BD con permisos mínimos |
| RNF-04 | Auditoría | Cada alta, cambio y baja queda en una bitácora inmutable (antes y después, usuario, IP, transacción), sin datos secretos. Hay registro de ingresos, fallos, bloqueos, cambios de rol y descargas |
| RNF-05 | Respaldo | `pg_dump` diario a la NAS con 30 días de retención; copia semanal fuera de la NAS; prueba de restauración mensual. La NAS en RAID 1 no reemplaza el respaldo |
| RNF-06 | Disponibilidad | Horario laboral; reinicio automático de servicios; monitoreo simple de salud (endpoint `/salud`) |
| RNF-07 | Rendimiento | Listas en menos de 1 s con 50 000 registros; subida de video por partes y reanudable; las vistas previas usan la copia liviana, nunca el original |
| RNF-08 | Usabilidad | Pocos clics; menú según rol; diseño adaptable y PWA instalable en el celular; en español |
| RNF-09 | Privacidad | Ley 29733: sin pacientes; talentos con acceso restringido; autorizaciones de imagen con vencimiento |
| RNF-10 | Mantenibilidad | Código organizado en MVC (ver 7.1), en repositorio Git privado; TypeScript estricto; migraciones versionadas; pruebas automáticas de reglas de negocio; diccionario regenerable |
| RNF-11 | Integridad | Las reglas críticas (bloqueo, aprobación, inmutabilidad) se aplican en la base de datos además de en la app |
| RNF-12 | Escalabilidad | Diseño para ~15 usuarios internos y cientos de solicitantes; el modelo admite nuevos módulos sin rehacer el núcleo |
| RNF-13 | Identidad | Las pantallas usan los personajes de Limablue (los nueve de la Oficina IA de la v3: Pietro, Pia y compañía) como apoyo visual: saludo del inicio, estados vacíos, ingreso y mensajes de logro. Son decorativos, livianos (WebP servido por el propio sistema) y cada persona puede ocultarlos |

---

## 7. Arquitectura propuesta

```
 Red interna (sedes)          PC servidor (CEJA)                      NAS WD EX2 Ultra
 ───────────────────          ─────────────────────────────────       ─────────────────
 Navegador / PWA  ──HTTPS──▶  Caddy (proxy, TLS)                      \\192.168.0.100\mktg
                              ├─ Frontend React (PWA)                   └─ Sistema\...
 Celular Yasica ──túnel────▶  ├─ API Node.js + TypeScript ──SMB──────▶     (archivos y
 (Cloudflare Tunnel           ├─ Worker: miniaturas y video (ffmpeg)        copias livianas)
  o WireGuard)                └─ PostgreSQL 16 (SSD) ──pg_dump diario──▶  Respaldos\
```

| Capa | Tecnología | Motivo |
|---|---|---|
| Base de datos | PostgreSQL 16 | Relacional, integridad, JSONB para campos variables, gratuito |
| API | Node.js 22 LTS + TypeScript + Fastify (o NestJS) | El equipo ya maneja TypeScript |
| Acceso a datos | Drizzle ORM o SQL directo | Respeta el SQL escrito a mano y las migraciones |
| Frontend | React + Vite, PWA | Instalable en el celular, notificaciones push |
| Archivos | SMB hacia la NAS + ffmpeg / sharp | Miniaturas y copias livianas |
| Despliegue | Docker Compose en la PC servidor | Un comando para levantar o restaurar todo |
| Proxy | Caddy | HTTPS automático e interno |
| Acceso externo | Cloudflare Tunnel con verificación por correo, o WireGuard | Sin abrir puertos; la IP fija no sirve en datos móviles |

Todo es software libre. El único costo es el hardware que ya se tiene.

### 7.1 Organización del código (MVC)

El sistema actual está casi todo en un solo `index.html` (pantallas, reglas y datos mezclados). El proyecto nuevo se ordena con el patrón **MVC**:

| Parte | Responsabilidad | Dónde |
|---|---|---|
| Modelo | Lectura y escritura en PostgreSQL | `backend/src/models/` |
| Vista | Pantallas y formularios (React) | `frontend/src/pages/`, `components/` |
| Controlador | Recibe la petición, valida permisos y datos, responde | `backend/src/controllers/` |
| Servicios | Reglas de negocio (flujos, aprobaciones, avisos), compartidas entre controladores | `backend/src/services/` |

```
sistema-marketing/
├── backend/                     Servidor: controladores, reglas y modelos
│   ├── src/
│   │   ├── config/              Conexión a BD, NAS y correo
│   │   ├── routes/              Rutas de la API (/api/solicitudes, ...)
│   │   ├── controllers/         Reciben y responden
│   │   ├── services/            Reglas: flujos, aprobaciones, avisos
│   │   ├── models/              Lectura y escritura en la base
│   │   ├── middlewares/         Sesión, permisos, registro de accesos
│   │   ├── utils/               Fechas, archivos, etc.
│   │   └── app.ts               Arranque del servidor
│   └── tests/                   Pruebas automáticas
├── frontend/                    Vistas
│   ├── public/                  Íconos y manifiesto PWA
│   └── src/
│       ├── pages/               Una pantalla por módulo
│       ├── components/          Piezas reutilizables
│       ├── services/            Llamadas a la API
│       ├── styles/              Estilos
│       └── main.tsx             Arranque de la app
├── database/
│   ├── 01_esquema.sql
│   ├── 02_datos_iniciales.sql
│   └── migraciones/             Cambios futuros numerados
├── docs/                        Plan, diccionario, diagramas
├── docker-compose.yml
└── .env.example                 Modelo de configuración (sin claves)
```

Cada módulo tiene un archivo por capa. Ejemplo, Solicitudes: `solicitudes.routes.ts` → `solicitudes.controller.ts` → `solicitudes.service.ts` → `solicitud.model.ts`, y la vista `pages/Solicitudes.tsx`.

### 7.2 Rediseño de las pantallas

El frontend actual tiene muchas cosas amontonadas: demasiadas opciones por vista, listas largas y campos que no se usan (vinil, panel, portada). Se reestructura por completo, según las necesidades reales de la empresa y de cada rol:

- Menú y pantalla de inicio según el rol; cada persona ve solo lo que usa.
- Se eliminan opciones y campos sin uso; los formularios muestran solo los campos del tipo de pieza elegido.
- Una tarea principal por pantalla, pocos botones, lo importante arriba.
- Filtros (día, mes, persona, estado) en lugar de listas largas.
- Diseño consistente (colores, botones, ubicaciones) y adaptado al celular.

| Rol | Pantalla de inicio |
|---|---|
| Gerencia | Pendientes de aprobar, con aprobar u observar |
| Coordinación | Solicitudes nuevas y trabajos atrasados |
| Equipo y practicantes | Mis trabajos de hoy y la semana, calendario del equipo |
| Compras y Logística | Bandeja de pedidos por estado |
| Controller | Reportes y registro de cambios |
| Áreas solicitantes | Formulario y estado de sus solicitudes |

Antes de programar se validan bocetos con el equipo; se ajusta en el piloto. Nuevas pantallas u opciones solo cuando la empresa o el personal las necesiten.

**Personajes de la marca (RNF-13).** La v3 tenía en su "Oficina IA" nueve personajes en 3D (Pietro, Pia y compañía), cada uno en tres vistas; son 27 imágenes WebP que pesan menos de 400 KB en total. Se reutilizan para dar calidez sin recargar:

- un personaje saluda en la pantalla de inicio y en el ingreso;
- acompañan los estados vacíos ("Todo al día", "Nada por aquí") y los mensajes de logro (pieza aprobada, trabajo publicado);
- nunca reemplazan texto ni botones, no se animan solos y se pueden ocultar desde las preferencias de cada persona;
- no se trae nada más de la Oficina IA: ni el simulador ni sus datos.

Ya están integrados así (5-dic-2026): Pietro saluda en el ingreso y en la portada de Inicio; Pia, Lola, Ramiro y Rex acompañan los estados vacíos según lo que significan (todo al día, guiones, búsqueda sin resultado, filtro sin resultado). Los mensajes de logro quedan sin personaje por ahora. Falta que Marketing confirme cuáles son oficiales (ver pendiente 7 de la sección 11); el que no lo sea se retira.

### 7.3 Archivos en la NAS

Nadie elige carpeta ni nombre: el sistema guarda cada archivo en su lugar. Todo se ordena con el código del trabajo (`TR-2026-00042`), que es el mismo en la pantalla, la carpeta y el nombre del archivo.

```
\\192.168.0.100\mktg\
├── Sistema\                                      Lo llena solo el sistema
│   ├── 2026\                                     Año en que se creó el trabajo
│   │   ├── AV\                                   Producción audiovisual
│   │   │   └── TR-2026-00042_reel-plantillas\
│   │   │       ├── LEEME.txt                     Datos del trabajo (se actualiza solo)
│   │   │       ├── 1_GUION\v1\  v2\
│   │   │       ├── 2_PREPRODUCCION\v1\
│   │   │       ├── 5_EDICION\v1\  v2\  v3\
│   │   │       ├── EVIDENCIAS\                   Capturas de aprobaciones
│   │   │       └── FINAL\                        Copia de la versión aprobada
│   │   └── DIS\                                  Diseño gráfico
│   │       └── TR-2026-00057_banner-escolar\
│   │           ├── 1_DISENO\v1\  v2\
│   │           ├── EVIDENCIAS\
│   │           └── FINAL\
│   ├── Solicitudes\2026\TK-2026-00031\           Adjuntos del área
│   ├── Compras\2026\RQ-2026-00008\               Cotizaciones y comprobantes
│   ├── Talentos\                                 Autorizaciones de imagen (solo TI y sistema)
│   ├── Licencias\
│   ├── _vistas\                                  Miniaturas y video 720p (se pueden regenerar)
│   └── _papelera\                                Borrado lógico, se elimina a los 90 días
├── Material_bruto\                               Lo copia el equipo audiovisual por red
│   └── 2026\TR-2026-00042_reel-plantillas\       Clips con el nombre de la cámara
└── Respaldos\                                    pg_dump diario (solo TI)
```

| Qué | Nombre | Ejemplo |
|---|---|---|
| Carpeta del trabajo | código + título corto | `TR-2026-00042_reel-plantillas` |
| Carpeta de etapa | orden + código de etapa | `5_EDICION` |
| Carpeta de versión | v + número | `v2` |
| Archivo | código + etapa + versión + nombre original limpio | `TR-2026-00042_EDICION_v2_reel-vertical.mp4` |
| Archivo final | código + FINAL + título corto | `TR-2026-00042_FINAL_reel-plantillas.mp4` |
| Material en bruto | nombre de la cámara, sin cambios | `C0012.MP4` |

- Título corto: minúsculas, sin tildes ni ñ, guiones en vez de espacios, máximo 30 caracteres. El nombre original queda en `dam.archivo.nombre_original`.
- Etapas sin archivos (Grabación, Publicación) no tienen carpeta.
- La carpeta del trabajo y su LEEME.txt se crean al subir el primer archivo; las de etapa y versión, igual.
- Quién escribe en la NAS: solo el servidor. La persona arrastra su archivo en el navegador y el servidor lo guarda; ninguna PC del equipo necesita la clave de la NAS para subir. La credencial de la NAS se guarda una sola vez en el Windows del servidor (Administrador de credenciales), no en el sistema ni en el `.env`. La carpeta se indica con `ARCHIVOS_DIR` y se comprueba con `npm run nas:probar` o en la pantalla **Archivos (NAS)**.
- Material en bruto: el sistema crea la carpeta en `Material_bruto` (almacén `NAS_BRUTO`); el equipo copia los clips desde el Explorador. Al cerrar la etapa Material se registran cantidad y peso.
- Al aprobarse la versión final se copia a `FINAL\`. Rehacer crea v3, v4… en las mismas carpetas; nada se reemplaza.
- Nadie crea, mueve ni renombra dentro de `Sistema\`. Revisión nocturna (existencia + SHA-256) con aviso a TI.
- Permisos: el equipo lee y copia desde `Sistema\`, no modifica. `Talentos\` y `Respaldos\` solo TI y la cuenta del sistema. La WD EX2 da permisos por carpeta compartida: esas carpetas se crean como compartidas aparte donde haga falta.
- Si cambia el título, la carpeta no se renombra: manda el código.
- Las carpetas actuales de la NAS no se mueven ni se tocan.
- Ubicar un trabajo: botón **Copiar ruta** en el sistema; desde la NAS, buscar el código en el sistema; desde un archivo suelto, su nombre trae código, etapa y versión.

---

## 8. Plan de desarrollo

Desarrollo a cargo del área de TI, por fases. Cada fase se entrega y se valida antes de pasar a la siguiente.

| Fase | Entregable | Módulos |
|---|---|---|
| 0. Cierre del levantamiento | Validación de este documento con el equipo y aprobación del controller | — |
| 1. Base | Repositorio, Docker, BD con auditoría, inicio de sesión, roles, catálogos, tickets con código y aprobación | M1, M2, M3 |
| 2. Flujos | Trabajos, etapas, versiones, editor de guion, aprobaciones con registro por terceros, vista de Gerencia en el celular | M4, M5 |
| 3. Archivos y actividades | Subida a la NAS, miniaturas, video liviano, calendario y actividades con horas | M6, M7 |
| 4. Operación | Filtros, contadores, reporte del día, notificaciones push, Compras, reportes básicos | M8, M9, M12 |
| 5. Piloto | Uso real en paralelo con Notion, ajustes, capacitación (30 min por rol), respaldos probados | — |
| 6. Salida en vivo | Se deja Notion y se apaga la v3, conservando un respaldo | — |
| 7. Mejoras | Grilla, campañas, directorio, comentarios sobre video, licencias, módulos heredados que se aprueben | M10, M11 |

**Criterios de éxito** (para el controller):
- el 100 % de las piezas pasan por el sistema;
- cero trabajos trabados "en revisión" por más de 3 días hábiles;
- toda aprobación tiene responsable y canal;
- los archivos finales se encuentran en la NAS en menos de 1 minuto;
- el reporte del día es correcto.

---

## 9. Modelo de datos (resumen)

56 tablas y 6 vistas en 13 esquemas. El detalle está en `03_diccionario_datos.md`.

```mermaid
erDiagram
  TICKET ||--o{ TRABAJO : origina
  PLANTILLA ||--o{ PLANTILLA_ETAPA : define
  PLANTILLA_ETAPA ||--o{ PLANTILLA_NIVEL : "niveles de aprobación"
  TRABAJO ||--o{ TRABAJO_ETAPA : recorre
  PLANTILLA_ETAPA ||--o{ TRABAJO_ETAPA : "se copia en"
  TRABAJO_ETAPA ||--o{ ETAPA_VERSION : "v1, v2..."
  ETAPA_VERSION ||--o{ ETAPA_VERSION_ARCHIVO : contiene
  ARCHIVO ||--o{ ETAPA_VERSION_ARCHIVO : ""
  ETAPA_VERSION ||--o{ APROBACION : "se decide"
  TICKET ||--o{ APROBACION : "se decide"
  PERSONA ||--o{ APROBACION : aprueba
  USUARIO ||--o{ APROBACION : registra
  TRABAJO ||--o{ ACTIVIDAD : "horas"
  TRABAJO ||--o{ PUBLICACION : "se publica"
  TRABAJO ||--o{ REQUERIMIENTO : "pide a Compras"
  PERSONA ||--o| USUARIO : "tiene cuenta"
  USUARIO ||--o{ USUARIO_ROL : "roles con vigencia"
```

**Decisiones de diseño**
- **Relacional (PostgreSQL)**, no documentos JSON como la v3. Las relaciones (ticket → trabajo → etapa → versión → aprobación) son el corazón del sistema. JSONB se usa solo para los campos que varían por tipo de pieza.
- **Persona y usuario separados.** Yasica o Henry pueden ser aprobadores o solicitantes sin tener cuenta.
- **Plantillas de flujo en tablas.** Agregar una etapa o cambiar quién aprueba es configuración, no código.
- **Archivos fuera de la BD.** La BD guarda la ruta y la huella; el binario vive en la NAS. La tabla `dam.almacen` permite cambiar de NAS sin tocar los registros.
- **Auditoría en tres capas:**
  1. columnas `creado_por` y `actualizado_por`;
  2. `aud.registro_cambio`, con antes y después de cada fila, inmutable;
  3. `flujo.historial_estado`, con la línea de tiempo de estados para los reportes.
- **La app identifica al usuario** con `SET LOCAL app.usuario_id` en cada transacción. Así los triggers saben quién hizo cada cambio.

**Cómo ver el diagrama**
- **Rápido:** abrir https://dbdiagram.io, crear un diagrama nuevo y pegar el contenido de `04_diagrama.dbml`.
- **Completo:** instalar PostgreSQL, ejecutar `01_esquema.sql` y `02_datos_iniciales.sql`, y abrir el ERD en DBeaver o pgAdmin.

---

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| Gerencia no aprueba en el sistema y todo se traba (problema de la v3) | RN-06: registro por terceros, rol alterno y delegación |
| La PC servidor falla | UPS, respaldo diario en la NAS y copia externa semanal; restauración con Docker en otra PC en menos de 1 hora |
| La NAS (2 discos) falla o se llena | Monitorear el espacio; copia de respaldos fuera de la NAS; política de limpieza de material bruto |
| El equipo sigue usando Notion | Piloto corto, importar lo útil de Notion y apagarlo en la fecha acordada |
| Desarrollo de una sola persona | Alcance por fases, MVP primero, código documentado y en Git |
| Datos sensibles (talentos, plantillas médicas) | Permisos restringidos, sin pacientes, auditoría de descargas |

## 11. Pendientes por validar con el equipo
1. Quién registra la publicación y si "impreso/instalado" cuenta como cierre (RN-14).
2. La lista final de tipos de pieza y sus extensiones (borrador cargado en `02_datos_iniciales.sql`).
3. Si los tickets requieren aprobación siempre o solo algunos tipos (hoy: siempre, con Coordinación como alterna).
4. El método de acceso externo de Yasica: túnel con verificación por correo o VPN.
5. Cuánto tiempo se guarda el material en bruto después de publicada la pieza.
6. Los nombres de las carpetas en la NAS (7.3), por si el equipo prefiere otros.
7. Qué personajes de la marca se usan en las pantallas (RNF-13): cuáles son oficiales, quién los hizo y si la empresa puede usarlos libremente.
