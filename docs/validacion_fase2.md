# Validación de la Fase 2 — Sistema de Marketing

Área de TI · Diciembre 2026

Esta lista sirve para revisar, punto por punto, lo construido en la Fase 2 (M4 Trabajos y flujos, M5 Revisión y aprobación). Cada punto dice **qué hacer** y **qué debe pasar**. Marque ✔ si se cumple; si no, anote lo que vio.

## 0. Preparación

| # | Paso | Resultado esperado |
|---|---|---|
| 0.1 | Detener y volver a ejecutar `npm run dev` | Al iniciar aplica sola la migración `002_campos_por_tipo_pieza.sql`. En el menú aparecen **Trabajos** y **Por aprobar** |
| 0.2 | `npm test` | 60 pruebas automáticas aprobadas (32 de la Fase 1 y 28 de la Fase 2) |
| 0.3 | Tener cuentas de prueba con estos roles: Gerencia, Coordinación, Líder de Audiovisual, Realizador, Diseñador y Practicante (Usuarios → *Nueva persona*) | Sin una cuenta con rol Gerencia no hay a quién elegir en "Quién decidió" |
| 0.4 | Tener al menos una solicitud **aprobada** (Fase 1) | Se usa en el punto 1.2 |

> Las pruebas se hacen con datos inventados. No se registran datos de pacientes en títulos, guiones ni comentarios (Ley 29733).

## 1. Crear trabajos (M4)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 1.1 | Trabajos → *Nuevo trabajo*. Elegir tipo de pieza "Reel / TikTok" | Aparecen los campos propios del video (duración, formato, dónde se publica) y se marca como **Sugerido** el flujo "Pieza audiovisual", con sus 6 etapas y quién aprueba en cada una | RF-20, RF-21 |
| 1.2 | Abrir una solicitud aprobada → *Crear trabajo* | El formulario llega con título, descripción, prioridad y fecha de la solicitud. Al crear, la solicitud pasa a **En producción** y muestra el trabajo en "Trabajos de esta solicitud" | RF-18 |
| 1.3 | Desde la misma solicitud, crear un segundo trabajo (por ejemplo, la versión digital) | Lo permite: una solicitud puede generar varios trabajos | RF-18 |
| 1.4 | Intentar crear un trabajo de una solicitud aún sin aprobar (escribiendo la dirección `/trabajos/nuevo?ticket=TK-…`) | "Solo se crean trabajos de solicitudes aprobadas o en producción" | RF-18 |
| 1.5 | Cambiar el tipo de pieza a "Panel" o "Afiche" | Cambian los campos (medidas, material, cantidad, acabado) y el flujo sugerido pasa a "Pieza gráfica impresa" | RF-21 |
| 1.6 | Dejar el título vacío, no elegir flujo o poner una fecha de compromiso pasada | Lo rechaza con un mensaje claro en cada caso | RF-20 |
| 1.7 | Con Controller | Puede ver los trabajos, pero no tiene el botón *Nuevo trabajo* ni puede editar. Compras no ve el menú Trabajos | RF-03 |
| 1.8 | Trabajos → *Flujos* | Muestra los 4 flujos con sus etapas y niveles de aprobación. **Revisar con Marketing que sean los correctos** | RF-09 |
| 1.9 | Al crear un trabajo, en **También participan** marcar a dos o tres personas más | El trabajo se crea con su equipo. A cada persona marcada le aparece en "Solo los míos" y en *Mis trabajos* de Inicio, y puede guardar y enviar las etapas | RF-22 |
| 1.10 | Elegir como responsable a alguien que ya estaba marcado en "También participan" | Esa persona deja de aparecer en la lista de participantes: nadie figura dos veces | RF-22 |

## 2. Trabajar las etapas (M4)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 2.1 | Abrir el trabajo → *Iniciar trabajo* | Pasa a **En curso**, se abre la primera etapa con su **Versión 1** | RF-22 |
| 2.2 | En Guion, escribir el texto | Debajo cuenta las palabras y estima cuánto dura leído en voz alta. *Guardar borrador* (o Ctrl+S) guarda sin enviar | RF-24 |
| 2.3 | *Enviar a revisión* con el guion vacío | "Escriba el contenido o agregue un enlace antes de terminar la etapa" | RF-24 |
| 2.4 | *Enviar a revisión* con el guion escrito | El trabajo pasa a **En revisión**. La versión enviada ya no se puede editar | RF-25, RF-29 |
| 2.5 | Terminar Preproducción, Grabación y Material (etapas sin aprobación) | Cada una se cierra y el trabajo avanza solo a la siguiente | RF-22 |
| 2.6 | En Edición, *Enviar a revisión* sin enlace | Pide el enlace al archivo (Drive, Frame.io u otro) | RF-23 |
| 2.7 | En una etapa, usar *Cambiar…* junto al responsable (con el responsable del trabajo, un líder o Coordinación) | La etapa queda a cargo de otra persona; esa persona ya ve el trabajo en "Solo los míos" | RF-22 |
| 2.8 | Hacer clic en una etapa anterior de la barra de etapas | Muestra sus versiones, con el texto o enlace de cada una y las decisiones que recibió | RF-23, RF-33 |
| 2.9 | Ficha → *Editar*: cambiar prioridad, fecha, marcar "Usa IA" y agregar personas en "También participan" | Se guarda; los cambios quedan en Auditoría | RF-22, RF-27 |
| 2.10 | *Pausar* con un motivo y luego *Reanudar* | En pausa no se puede editar ni enviar; al reanudar vuelve al estado en que estaba | RF-28 |
| 2.11 | *Descartar* sin motivo, y luego con motivo (Líder, Coordinación o Gerencia) | Sin motivo no lo permite. Con motivo queda **Descartado**: nada se borra, las versiones siguen visibles | RF-26 |
| 2.12 | Con Practicante, intentar descartar | No tiene el botón | RF-26 |
| 2.13 | Trabajos → vista **Guiones**, buscar una frase de un guion | Lista los trabajos cuyo guion la contiene, con el fragmento resaltado | RF-24 |
| 2.14 | Tablero y Lista: probar "Solo los míos", el buscador y las pestañas de la lista | Filtran como se espera; el tablero muestra la etapa y el avance de cada trabajo | RF-20 |
| 2.15 | Mirar un trabajo hecho entre varios en el Tablero, en la Lista (columna **Equipo**) y en su detalle | Se ven los avatares de todo el equipo, primero el responsable; al pasar el cursor salen los nombres. En la ficha aparecen "También participan" y, si alguna etapa está a cargo de otra persona, "Por etapa" | RF-22 |

## 3. Revisión y aprobación (M5)

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 3.1 | Con Gerencia, abrir *Por aprobar* | Aparece el guion enviado, con su texto, quién lo envió y la nota del equipo. El menú muestra cuántos esperan su decisión | RF-32 |
| 3.2 | *Observar* sin escribir nada | No lo permite: pide el motivo o qué hay que corregir | RF-30 |
| 3.3 | *Observar* con un comentario | El trabajo pasa a **Por corregir**; se abre la **Versión 2** con el texto de la anterior. La versión 1 queda como "Observada" con la observación | RF-25, RF-30 |
| 3.4 | Con el Realizador, corregir y volver a enviar | El trabajo muestra arriba "Hay que corregir" con la observación de Gerencia; al enviar vuelve a *Por aprobar* | RF-30 |
| 3.5 | Con Coordinación como autora de un guion (es aprobador alterno de Gerencia), intentar aprobarlo ella misma | No tiene la opción "Decido yo": nadie aprueba su propio trabajo en ese nivel. En *Revisión interna* el Líder sí puede aprobar lo propio | RN-07 |
| 3.6 | Gerencia responde por WhatsApp. Con Coordinación, un Líder o el Realizador: abrir el trabajo → *Registrar la decisión de otra persona* → Aprobar, "Quién decidió": Gerencia, canal WhatsApp | Queda aprobado **a nombre de Gerencia**, con la nota "Lo comunicó por WhatsApp · lo registró …" | RF-31 |
| 3.7 | En Edición: el Líder de Audiovisual aprueba (Revisión interna) | Pasa al segundo nivel, **Aprobación Gerencia**; Gerencia no puede decidir antes de la revisión interna | RF-29 |
| 3.8 | Con Gerencia, *Rechazar* la edición eligiendo "Se rehace desde: Guion" | El trabajo vuelve a Guion con una versión nueva; las etapas intermedias quedan pendientes. Ninguna versión anterior se borra | RF-30 |
| 3.9 | Rehacer hasta que Gerencia apruebe la edición | La versión aprobada queda marcada como **Versión final** | RF-25 |
| 3.10 | Intentar cambiar una versión aprobada (no hay botón; lo impide también la base de datos) | No se puede | RN-03 |
| 3.11 | Gerencia delega "Solo piezas" a otra persona (Delegaciones) | Esa persona ve los pendientes en *Por aprobar* y puede decidir; queda anotado "Por delegación de …" | RF-06 |
| 3.12 | Abrir *Por aprobar* en un celular con la cuenta de Gerencia | Tarjetas grandes con *Aprobar*, *Observar* y *Ver todo*; el menú queda abajo | RF-32 |
| 3.13 | Trabajo de Diseño creado desde una solicitud: enviar el diseño | Espera la **Validación del solicitante**. Diseño registra la conformidad que el área dio de palabra o por WhatsApp y queda a nombre del solicitante | RF-29, RF-31 |
| 3.14 | En el detalle, revisar *Historial* y las versiones | Cada envío y cada decisión aparece con quién, cuándo y por qué medio | RF-33 |

## 4. Comentarios y cierre

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 4.1 | Escribir un comentario con `@usuario` de alguien del equipo | El comentario muestra "Mencionó a …". (El aviso a la persona llega en la Fase 4) | RF-34 |
| 4.2 | En la etapa Publicación: registrar tipo, canal, fecha y enlace | El trabajo pasa a **Publicado** (o **Entregado** si fue impreso, entregado o instalado) y la ficha muestra dónde y cuándo salió | RF-57 |
| 4.3 | Poner una fecha de publicación futura | No lo permite | RF-57 |
| 4.4 | Intentar editar un trabajo publicado | No se puede | RF-25 |
| 4.5 | Terminar (publicar o entregar) un trabajo que nació de una solicitud y no tiene otros trabajos abiertos | La solicitud pasa sola de **En producción** a **Por validar** y su historial dice "Terminó el trabajo TR-…: falta la conformidad del solicitante". El trabajo muestra un aviso con el enlace a la solicitud y, en la ficha, el estado de la solicitud | RF-17, RF-18 |
| 4.6 | Con una solicitud que tiene dos trabajos, terminar solo uno | La solicitud sigue **En producción** hasta que el otro termine o se descarte | RF-18 |
| 4.7 | Descartar el único trabajo de una solicitud | La solicitud **no** se entrega sola: queda **En producción** para que Marketing cree otro trabajo o la cancele | RF-18 |
| 4.8 | En la solicitud **Por validar**, registrar la respuesta del solicitante (o que responda desde su enlace) | "Conforme" o "Con observaciones" la deja **Cerrada**; "No conforme" la devuelve a **En producción** | RF-17 |

## 5. Confidencialidad

| # | Qué hacer | Qué debe pasar | RF |
|---|---|---|---|
| 5.1 | Crear un trabajo marcado **Confidencial** | Solo lo ven quienes participan, Líderes, Coordinación, Gerencia, Controller y TI | RF-27, RN-10 |
| 5.2 | Con Practicante, buscarlo en Trabajos o abrir su dirección | No aparece; al abrirlo dice que no existe | RN-10 |
| 5.3 | Agregar al practicante en "También participan" | Ahora sí lo ve | RN-10 |

## 6. Inicio

| # | Qué hacer | Qué debe pasar |
|---|---|---|
| 6.1 | Abrir Inicio con Gerencia cuando hay piezas en revisión | Aviso "N piezas esperan su decisión" con el botón *Revisar* |
| 6.2 | Revisar los contadores de Producción | Coinciden con el tablero de Trabajos |

## 7. Decisiones pendientes con Marketing

| # | Tema | Para qué |
|---|---|---|
| 7.1 | Confirmar las etapas y los aprobadores de cada flujo (Trabajos → *Flujos*) | Si algo cambia, por ahora lo ajusta TI |
| 7.2 | Confirmar los campos por tipo de pieza (medidas, duración, formato…) | Están en el parámetro `trabajo.campos_por_grupo`; se cambian sin tocar código |
| 7.3 | Confirmar quién puede registrar decisiones de Gerencia (hoy: Coordinación, Líderes, Realizadores y Diseñadores) | Regla RN-06 |
| 7.4 | Motivos de corrección, rechazo y descarte (Catálogos → Motivos) | Aparecen al observar, rechazar o descartar |
| 7.5 | Regla RN-14: quién registra la publicación y si "impreso / instalado" cuenta como cierre | Hoy la registra quien tiene el permiso de publicaciones, y "impreso", "entregado" o "instalado" cierran el trabajo como **Entregado** |
| 7.6 | Trabajos entre varios: ¿basta con "responsable + participantes" o hace falta decir qué hace cada uno (cámara, edición, diseño…)? | Hoy todo participante puede avanzar el trabajo; el detalle por persona se da asignando etapas |

## 8. Lo que no entra en la Fase 2

| Pendiente | Dónde se hará |
|---|---|
| Subir archivos al sistema (videos, artes, guiones en PDF). Por ahora el entregable se registra con un **enlace** | Fase 3, con la NAS |
| Adjuntar la captura de WhatsApp como evidencia al registrar la decisión de otra persona | Fase 3 |
| Avisos por correo o en el sistema: pieza enviada a revisión, observada, mención en un comentario | Fase 4 |
| Editor de flujos en pantalla (crear o cambiar etapas y aprobadores). Hoy se **consultan** en pantalla y los cambios los aplica TI | Queda pendiente de la Fase 2. Hay que definir antes qué pasa con los trabajos en curso cuando cambia su flujo |
| Calendario de grabaciones y de publicaciones | Fase 4 |
| Verificación en dos pasos para Gerencia (RF-07) | Antes de abrir el acceso desde fuera de la red |

## 9. Notas técnicas

- Tablas usadas (ya existían en el esquema): `flujo.plantilla`, `flujo.plantilla_etapa`, `flujo.plantilla_nivel`, `flujo.trabajo`, `flujo.trabajo_etapa`, `flujo.etapa_version`, `flujo.aprobacion`, `flujo.comentario`, `flujo.mencion`, `flujo.trabajo_participante` y `pub.publicacion`.
- `flujo.aprobacion` solo admite altas: una decisión no se edita ni se borra. La base impide aprobar el trabajo propio en los niveles que no lo permiten y exige el canal cuando otra persona registra la decisión.
- La única migración nueva es `database/migraciones/002_campos_por_tipo_pieza.sql` (agrega un parámetro; no cambia tablas).
- Servicio: `backend/src/services/trabajo.service.ts`. Pruebas: `backend/tests/fase2.test.ts`.
- Pantallas nuevas: Trabajos, Nuevo trabajo, detalle del trabajo, Por aprobar y Flujos.
