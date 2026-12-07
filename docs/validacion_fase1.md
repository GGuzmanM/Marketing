# Validación de la Fase 1 — Sistema de Marketing

Área de TI · Diciembre 2026

Esta lista sirve para revisar, punto por punto, lo construido en la Fase 1 (M1 Seguridad, M2 Catálogos, M3 Tickets) antes de pasar a la Fase 2. Cada punto dice **qué hacer** y **qué debe pasar**. Marque ✔ si se cumple; si no, anote lo que vio.

## 0. Preparación

| # | Paso | Resultado esperado |
|---|---|---|
| 0.1 | En la carpeta del proyecto: `npm install` y luego `npm run dev` | Se abre en `http://localhost:5173`. Sin `DATABASE_URL` usa una base local de prueba (`datos_locales/`) |
| 0.2 | Crear el primer administrador: `npm run db:crear-admin -- --usuario <usuario> --nombres <nombres> --apellidos <apellidos>` | Muestra la contraseña temporal **una sola vez** |
| 0.3 | `npm test` | 32 pruebas automáticas aprobadas |

> Para probar con PostgreSQL: crear la base `mkt_sistema` (PostgreSQL 16) con un usuario propietario, poner `DATABASE_URL` en `.env` y ejecutar `npm run db:instalar`. La contraseña de la base no se envía por chat ni correo.

## 1. Inicio de sesión y seguridad (M1)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 1.1 | Ingresar con la contraseña temporal | Obliga a cambiarla antes de mostrar cualquier pantalla | RF-01 |
| 1.2 | Intentar una contraseña nueva de menos de 10 caracteres, sin números o que contenga el usuario | La rechaza con un mensaje claro | RF-01 |
| 1.3 | Ingresar con usuario inexistente y con contraseña equivocada | El mensaje es el mismo en ambos casos (no revela qué usuarios existen) | RF-04 |
| 1.4 | Fallar 5 veces seguidas con un usuario | Queda bloqueado 15 minutos; en Auditoría → Eventos aparece "Bloqueo por intentos" | RF-04 |
| 1.5 | Desbloquearlo desde Usuarios → ficha → *Desbloquear* | Puede ingresar de nuevo; queda el evento "Desbloqueo" | RF-04 |
| 1.6 | Ingresar con un usuario de Gerencia | La sesión dura 30 días (parámetro `sesion.horas_gerencia`); las demás 12 horas | RF-05 |
| 1.7 | Con una persona conectada, reiniciar su contraseña o desactivar su cuenta | Su sesión se cierra al momento (la próxima acción la manda a ingresar) | RF-05 |
| 1.8 | Ingresar con roles distintos (Diseño, Practicante, Controller, Compras) | Cada uno ve solo su menú. Ej.: Controller ve Solicitudes y Auditoría; Practicante no ve Usuarios ni Auditoría | RF-03 |

## 2. Usuarios, roles y delegaciones (M1)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 2.1 | Usuarios → *Nueva persona* con cuenta y un rol | Muestra la contraseña temporal una sola vez; la persona aparece en la lista | RF-01 |
| 2.2 | Registrar una persona **sin** cuenta (ej. un modelo externo) | Queda como persona, sin usuario | — |
| 2.3 | Crear dos cuentas con el mismo usuario | La segunda se rechaza: "Ese nombre de usuario ya está en uso" | RF-01 |
| 2.4 | En una ficha, *Asignar rol* "Coordinación" con fecha final (reemplazo por vacaciones) | Aparece con su vigencia; al pasar la fecha deja de dar permisos sin borrar el historial | RF-02 |
| 2.5 | *Retirar* un rol | Desaparece de los roles vigentes; queda en el historial y en Auditoría → "Rol retirado" | RF-02 |
| 2.6 | Intentar retirar el rol al único Administrador TI, o desactivar la propia cuenta | El sistema lo impide | RF-02 |
| 2.7 | Con un usuario de Gerencia: Delegaciones → delegar "Solo solicitudes" a Coordinación hasta una fecha | La persona delegada puede aprobar; el historial del ticket dice "por delegación de …" | RF-06 |
| 2.8 | Anular la delegación | La persona delegada ya no ve el botón *Aprobar* | RF-06 |

## 3. Catálogos (M2)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 3.1 | Catálogos → Sedes → *Agregar* | Aparece en el formulario público de solicitudes (si es de Recepción) | RF-08 |
| 3.2 | *Desactivar* esa sede | Deja de ofrecerse en los formularios, pero las solicitudes antiguas la siguen mostrando | RF-08 |
| 3.3 | Revisar Áreas, Tipos de pieza, Canales, Tipos de actividad, Motivos y Tipos de requerimiento | Se pueden agregar y editar; el código no cambia después de creado | RF-08 |
| 3.4 | Con un usuario de Diseño o Audiovisual: Catálogos → Lugares → *Agregar* | Lo permite; en los demás catálogos solo puede consultar | RF-10 |
| 3.5 | Revisar que los catálogos iniciales sean los correctos (áreas, sedes, tipos de pieza) | Anotar lo que falte o sobre para corregirlo | — |

## 4. Solicitudes (M3)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 4.1 | Abrir `/solicitar` sin iniciar sesión y enviar una solicitud | Entrega el código **TK-AAAA-NNNNN** y un **enlace personal** para seguirla y dar conformidad | RF-11, RF-12 |
| 4.2 | Elegir Recepción sin sede, o prioridad Urgente sin motivo | Pide la sede / el motivo | RF-11, RF-16 |
| 4.3 | Enviar más de 10 solicitudes en 10 minutos desde el mismo equipo | Bloquea por unos minutos ("Demasiados intentos") | RF-19 |
| 4.4 | Consultar con el código en `/consultar` | Muestra estado y área que atiende; no muestra datos de otras personas. Si es confidencial, oculta el título | RF-12 |
| 4.5 | En el sistema: solicitud → *Pedir información* con un mensaje | El solicitante ve ese mensaje al consultar su código | RF-15 |
| 4.6 | *Ya llegó la información* → *Aprobar* eligiendo Diseño o Audiovisual y responsable | Pasa a "Aprobada"; queda registro en historial y en la tabla de aprobaciones | RF-14, RF-15 |
| 4.7 | Con un Practicante, abrir una solicitud por aprobar | No ve *Aprobar*; si lo intenta por otra vía, el servidor lo rechaza | RF-14 |
| 4.8 | *Marcar como duplicada* indicando el código original | Queda "Duplicada" con enlace a la original | RF-15 |
| 4.9 | *Rechazar* sin motivo y luego con motivo | Sin motivo no deja; con motivo queda "Rechazada" | RF-14 |
| 4.10 | *Asignar / editar*: cambiar prioridad, plazo acordado, responsable, confidencial | Se guarda y la bandeja lo muestra; la confidencial solo la ven quienes tienen permiso y la persona responsable | RF-16 |
| 4.11 | La persona responsable: *Iniciar producción* → *Entregar para validación* | Pasa a "En producción" y luego "Por validar". En Solicitudes → "Asignadas a mí" la ve | — |
| 4.12 | El solicitante abre su enlace personal y responde "No conforme" con comentario | Vuelve a "En producción" con el comentario en el historial | RF-17 |
| 4.13 | Entregar de nuevo y responder "Conforme" desde el enlace | Queda "Cerrada", resultado "Conforme" | RF-17 |
| 4.14 | En otra solicitud, Marketing usa *Registrar respuesta del solicitante* (ej. le respondió por WhatsApp) | Se cierra indicando el medio ("Respuesta del solicitante por WhatsApp") | RF-17 |
| 4.15 | *Cerrar sin respuesta* cuando el solicitante no contesta | Queda "Cerrada", resultado "Sin respuesta" | RF-17 |
| 4.16 | Solicitudes → *Registrar pedido* tipo "Verbal" (ej. Gerencia en reunión) y tipo "Interno" (Diseño ↔ Audiovisual) | Recibe código TK y entra al mismo flujo | RF-13 |
| 4.17 | Intentar una acción que no corresponde al estado (ej. aprobar una cerrada) | El sistema la rechaza | — |

## 5. Auditoría

| # | Qué hacer | Qué debe pasar | RNF |
|---|---|---|---|
| 5.1 | Con Controller o TI: Auditoría → Cambios, filtrar por tabla `tic.ticket` | Lista cada alta y cambio con usuario, fecha, IP y valores antes/después (clic en la fila) | RNF-04 |
| 5.2 | Revisar un cambio de usuario o de contraseña | Nunca se muestran contraseñas, huellas ni claves | RNF-04 |
| 5.3 | Auditoría → Eventos de seguridad | Ingresos, fallos, bloqueos, reinicios de contraseña y cambios de rol | RNF-04 |
| 5.4 | Con Diseño o Practicante, abrir `/auditoria` | "No tiene permiso" | RNF-04 |

## 6. Antes de instalar en el servidor

| # | Pendiente | Responsable |
|---|---|---|
| 6.1 | Crear la base PostgreSQL 16 en el servidor in house y poner `DATABASE_URL` en `.env` (sin compartir la contraseña) | TI |
| 6.2 | Definir `RED_INTERNA` en `.env` con los rangos de la red de la empresa (ej. `192.168.0.0/16`) para que el formulario sin sesión solo funcione dentro de la red | TI |
| 6.3 | HTTPS en el servidor y `COOKIE_SEGURA=true` | TI |
| 6.4 | Probar la instalación con Docker (`docker compose up -d --build`); aún no se probó porque el equipo de desarrollo no tiene Docker | TI |
| 6.5 | Confirmar con Marketing los catálogos iniciales y los roles de cada persona | Coordinación de Marketing |
| 6.6 | Respaldo diario de la base a la NAS (RNF-05) | TI |

## 7. Lo que no entra en la Fase 1

| Pendiente | Dónde se hará |
|---|---|
| Verificación en dos pasos (TOTP) para TI y Gerencia (RF-07) | Antes de abrir el acceso externo de Gerencia |
| Adjuntos en el formulario de solicitudes (RF-11) | Fase 3, cuando se conecte la NAS |
| Convertir una solicitud en uno o varios trabajos (RF-18) | Fase 2, con los flujos de Audiovisual y Diseño |
| Editor de plantillas de flujo (RF-09) | Fase 2 |
| Avisos por correo o en el sistema (por ejemplo, al pedir información o al entregar) | Fase 4. Por ahora el solicitante consulta con su código o enlace |
| Que Coordinación registre una aprobación que Gerencia dio por WhatsApp (la base ya lo admite) | Fase 2, junto con las aprobaciones de piezas |

## 8. Notas técnicas

- Los cambios en la base se hacen con migraciones en `database/migraciones/` (la primera, `001_clave_validacion_ticket.sql`, agrega la clave del enlace personal; se guarda solo su huella SHA-256). El sistema las aplica al iniciar.
- El límite de envíos por IP está en memoria (se reinicia si se reinicia el servidor). El bloqueo de cuentas por intentos sí se guarda en la base.
- Diccionario de datos actualizado: `docs/03_diccionario_datos.md` y `docs/04_diagrama.dbml`.
