# Validación de la Fase 3 — Sistema de Marketing

Área de TI · Diciembre 2026

Esta lista sirve para revisar, punto por punto, lo construido en la Fase 3 (M6 Archivos en la NAS, M7 Actividades). Cada punto dice **qué hacer** y **qué debe pasar**. Marque ✔ si se cumple; si no, anote lo que vio.

## Cómo funciona la subida a la NAS (leer primero)

- La persona **solo arrastra su archivo** a la etapa del trabajo, en el navegador. No elige carpeta ni le pone nombre.
- El archivo viaja al **servidor del sistema** y es el servidor quien lo guarda en la NAS, en la carpeta que corresponde y con el nombre ordenado.
- Por eso **ninguna PC del equipo necesita la clave de la NAS** para subir. El usuario y la contraseña de la NAS se configuran **una sola vez**, en el Windows del equipo donde corre el sistema. El sistema no los guarda ni los pide.
- Antes de cada subida el sistema comprueba que puede escribir en la NAS. Si no puede, avisa "No se puede guardar archivos en este momento… Avise a TI" y no pierde nada de lo ya guardado.

## 0. Preparación

| # | Paso | Resultado esperado |
|---|---|---|
| 0.1 | Detener y volver a ejecutar `npm run dev` (hay una librería nueva para las miniaturas; si faltara, `npm install`) | En el menú aparece **Actividades** y, para TI, **Archivos (NAS)**. No hay migraciones nuevas |
| 0.2 | `npm test` | 82 pruebas automáticas aprobadas (32 de la Fase 1, 28 de la Fase 2 y 22 de la Fase 3) |
| 0.3 | Sin configurar nada más | Los archivos se guardan en `datos_locales/archivos` de este equipo. Sirve para probar todo antes de conectar la NAS |

### Conectar la NAS (lo hace TI, una sola vez, en el equipo servidor)

| # | Paso | Resultado esperado |
|---|---|---|
| 0.4 | Con la **misma cuenta de Windows que ejecuta el sistema**: si la carpeta de la NAS ya abre en el Explorador sin pedir clave, no hay nada que hacer. Si la pide, guardar la credencial: `cmdkey /add:192.168.0.100 /user:USUARIO_DE_LA_NAS /pass` | Windows pide la contraseña y la guarda en su Administrador de credenciales. No se escribe en ningún archivo del sistema |
| 0.5 | Abrir `\\192.168.0.100\…` en el Explorador y crear un archivo de prueba dentro de la carpeta del sistema | Abre sin pedir clave y deja crear y borrar |
| 0.6 | En el `.env`, poner `ARCHIVOS_DIR=\\192.168.0.100\mktg\Sistema` (**confirmar el nombre real del recurso compartido**) y reiniciar el sistema | — |
| 0.7 | `npm run nas:probar`, o entrar como TI a **Archivos (NAS)** → *Probar ahora* | "El sistema puede guardar archivos", con el espacio libre de la NAS. Si falla, dice el motivo (no encuentra el equipo, usuario o clave incorrectos, sin permiso de escritura, sin espacio) y los pasos para arreglarlo |
| 0.8 | Desconectar la NAS (o poner una ruta que no existe) e intentar subir un archivo | La subida no empieza y avisa que se informe a TI. La pantalla **Archivos (NAS)** muestra el estado en rojo |

> Usar para la NAS una cuenta propia del sistema (no la personal de alguien), con permiso de lectura y escritura solo sobre la carpeta `Sistema`.
> Las pruebas se hacen con archivos inventados. No se suben fotos, radiografías ni datos de pacientes (Ley 29733).

## 1. Subir arrastrando (M6)

| # | Qué hacer | Qué debe pasar | RF / regla |
|---|---|---|---|
| 1.1 | Abrir un trabajo de Diseño en curso. Arrastrar una imagen desde el Explorador a la zona "Arrastre aquí sus archivos" | La zona se resalta al pasar encima. Aparece la barra de avance y luego el archivo en la lista, con su miniatura, peso y medidas. Aviso: "…se guardó en la NAS" | RF-36 |
| 1.2 | Arrastrar varios archivos a la vez (un PSD, un PDF, un video) | Se suben de uno en uno, cada uno con su barra. Acepta cualquier formato de trabajo | RF-36 |
| 1.3 | Usar "elíjalos de su equipo" en vez de arrastrar | Funciona igual (necesario en celular) | RF-36 |
| 1.4 | Revisar la carpeta en la NAS (la ficha del trabajo muestra **Carpeta en la NAS** con botón para copiar la ruta) | `Sistema\2026\DIS\TR-2026-00001_titulo-del-trabajo\1_DISENO\v1\TR-2026-00001_DISENO_v1_nombre-del-archivo.png`. También hay un `LEEME.txt` con los datos del trabajo | RF-37 |
| 1.5 | Subir un video grande (1 GB o más) y, a mitad, desconectar el cable de red unos segundos | Muestra "Se cortó la red, reintentando…" y, al volver, **continúa desde donde quedó** (no empieza de cero) | RF-36 |
| 1.6 | Durante una subida, intentar cerrar la pestaña | El navegador pregunta antes de salir. Con *Cancelar* en la barra, la subida se detiene y no deja restos | RF-36 |
| 1.7 | Arrastrar un `.exe`, un `.bat` o un archivo vacío | Lo rechaza con el motivo. Una carpeta arrastrada pide comprimirla en `.zip` | RF-36 |
| 1.8 | Subir dos veces el mismo archivo (aunque tenga otro nombre) | Lo guarda y avisa: "Ojo: el mismo archivo ya estaba en TR-…" | RF-40 |
| 1.9 | En una etapa que exige archivo, pulsar *Enviar a revisión* sin subir nada ni poner enlace | "Suba el archivo (arrástrelo a la etapa) o agregue un enlace antes de terminar." Con un archivo **o** con un enlace sí deja enviar | RF-23 |
| 1.10 | Quitar un archivo del borrador (ícono de papelera) | Pide confirmar. Sale de la lista y en la NAS pasa a `_papelera\2026-12\` (no se borra) | RF-37 |
| 1.11 | Enviar la etapa a revisión e intentar quitar un archivo | Ya no hay papelera: lo enviado no se toca. Una corrección abre la versión 2, con su propia carpeta `v2` | RF-25 |
| 1.12 | Cambiar el título del trabajo y subir otro archivo | Se guarda en la **misma** carpeta (no se crea otra con el título nuevo) | RF-37 |
| 1.13 | Con alguien que no participa del trabajo (y no dirige), intentar subir | No aparece la zona de subida | RF-03 |

## 2. Ver, descargar y miniaturas (M6)

| # | Qué hacer | Qué debe pasar | RF / regla |
|---|---|---|---|
| 2.1 | Pulsar la miniatura de una imagen | Se abre en grande dentro del sistema. Se cierra con la X, con Esc o pulsando fuera | RF-38 |
| 2.2 | Pulsar un video (MP4) o un audio | Se reproduce dentro del sistema y permite saltar a cualquier punto sin esperar a que cargue todo | RF-38 |
| 2.3 | Pulsar un PDF o un TXT | Se abre en otra pestaña | RF-38 |
| 2.4 | Pulsar la flecha de descarga | Descarga el original con su nombre original | RF-36 |
| 2.5 | Con un PSD, AI o MOV que el navegador no muestra | Se ve el ícono con el tipo; solo se puede descargar | RF-38 |
| 2.6 | Entrar a **Por aprobar** con quien revisa | Cada tarjeta muestra los archivos de la versión, con miniatura, para decidir sin abrir el trabajo | RF-29 |
| 2.7 | Trabajo confidencial: con un practicante que no participa, intentar abrir el archivo (copiando su dirección) | "No existe ese archivo" | RN-10 |
| 2.8 | Abrir el sistema desde el celular y ver un trabajo con archivos | La lista y el visor se acomodan a la pantalla | RF-32 |

## 3. Evidencia de una decisión y versión final (M5/M6)

| # | Qué hacer | Qué debe pasar | RF / regla |
|---|---|---|---|
| 3.1 | Con una pieza en revisión, usar *Registrar la decisión de otra persona*. Arrastrar a **Evidencia** la captura del WhatsApp | Acepta imagen, PDF o audio de hasta 50 MB. Un Word u otro formato lo rechaza | RF-31 |
| 3.2 | Quitar la evidencia y subir otra antes de registrar | Lo permite | RF-31 |
| 3.3 | Registrar la decisión | En la versión queda la decisión con "Lo comunicó por WhatsApp · lo registró …" y la **evidencia** a la vista. En la NAS: carpeta `EVIDENCIAS` del trabajo | RF-31 |
| 3.4 | Intentar quitar la evidencia de una decisión ya registrada | No hay forma: queda para siempre | RF-33 |
| 3.5 | Trabajo **sin solicitud** en el nivel "Validación del solicitante": registrar la conformidad de otra persona | Pide elegir **quién dio la conformidad** entre quienes coordinan (antes no dejaba registrar) | RN-06 |
| 3.6 | Aprobar la última etapa de producción | La versión queda con la marca **Versión final** y sus archivos se copian a la carpeta `FINAL` del trabajo, con nombre limpio | RF-39 |

## 4. Adjuntos de una solicitud (M3/M6)

| # | Qué hacer | Qué debe pasar | RF / regla |
|---|---|---|---|
| 4.1 | Abrir una solicitud abierta (con Marketing) y arrastrar un logo o un texto a **Adjuntos** | Queda en la lista. En la NAS: `Sistema\Solicitudes\2026\TK-2026-00001\` | RF-36 |
| 4.2 | Cerrar o rechazar la solicitud | Los adjuntos se siguen viendo, pero ya no se pueden agregar ni quitar | RF-36 |

## 5. Actividades y plan semanal (M7)

| # | Qué hacer | Qué debe pasar | RF / regla |
|---|---|---|---|
| 5.1 | Actividades → *Registrar actividad*. Tipo "Grabación", título, hoy, de 09:00 a 12:30 | La duración se calcula sola (3 h 30 min). Si no elige lugar: "Indique dónde es: grabación necesita una sede o un lugar" | RF-43, RF-44 |
| 5.2 | En **Dónde**, elegir una sede; en otra actividad, "Otro lugar (escribirlo)" con *Guardarlo para la próxima vez* | El lugar escrito aparece luego en "Lugares registrados" | RF-44, RF-10 |
| 5.3 | Marcar a dos personas en **Quiénes más participaron** y escribir un doctor o modelo en "Talentos u otras personas" | La tarjeta muestra a todo el equipo. En **Horas de la semana**, las horas cuentan para **cada** persona que participó | RF-43, RF-44 |
| 5.4 | Registrar una reunión sin horas, solo con "Duración: 45" | La acepta. Sin horas ni duración: "Indique cuánto duró…" | RF-43 |
| 5.5 | Registrar como "Ya se hizo" con fecha de mañana | Lo rechaza: lo que aún no pasa se guarda como programado | RF-43 |
| 5.6 | Con el botón **+** de un día futuro, programar una grabación | Queda en ese día con la marca **Programada** (borde punteado). Así se arma el **plan semanal de grabaciones**; el filtro "Tipo: Grabación" deja solo esas | RF-45 |
| 5.7 | El día de la grabación, abrirla y elegir "Ya se hizo" → *Marcar como hecha* | Pasa a realizada y sus horas se suman a "Hechas" | RF-45 |
| 5.8 | Abrir una programada → *Cancelar actividad*, con motivo | Queda tachada como **Cancelada**, con su motivo, y no suma horas | RF-45 |
| 5.9 | Flechas de semana, "Esta semana", filtro por persona ("Mis actividades") y por tipo | La vista y las horas cambian según el filtro | RF-45 |
| 5.10 | Escribir un código en **Trabajo relacionado** (o elegirlo de la lista) | La actividad queda unida al trabajo. Si el trabajo es confidencial, la actividad también | RF-43 |
| 5.11 | Con un diseñador, intentar cambiar una actividad en la que no participa; con Coordinación o un líder, registrar una actividad **a nombre de** otra persona | El primero solo puede verla. Quien dirige sí puede registrar y corregir las de su equipo | RF-03 |
| 5.12 | Marcar una actividad como **Confidencial** | Solo la ven quienes participan, quien la registró y quienes tienen permiso de ver lo confidencial | RN-10 |
| 5.13 | Con Controller o Gerencia | Ven la semana y las horas, sin botones para registrar | RF-03 |
| 5.14 | Auditoría → tabla `ops.actividad` | Queda quién registró o cambió cada actividad | Auditoría |

## 6. Decisiones pendientes con Marketing y Gerencia

| # | Tema | Para qué |
|---|---|---|
| 6.1 | Nombre real del recurso compartido de la NAS y cuenta que usará el sistema (hoy se asume `\\192.168.0.100\mktg\Sistema`) | Para conectar la NAS (puntos 0.4 a 0.7) |
| 6.2 | ¿Quién puede **descargar originales**? Hoy: todo Marketing, Gerencia y Compras; Controller solo ve en pantalla | Permiso `archivo.descargar_original` |
| 6.3 | ¿Los solicitantes deben poder adjuntar archivos en el formulario público? Hoy los adjunta Marketing en la solicitud | Requiere límites de tamaño y revisión, por ser un formulario sin sesión |
| 6.4 | Tipos de actividad (Catálogo): ¿están completos? ¿"Descarga de material" y "Gestión con proveedores" aplican a todos? | Hoy: Reunión, Evento, Grabación, Descarga y orden de material, Apoyo, Gestión con proveedores, Otro |
| 6.5 | ¿Cuánto tiempo atrás se puede corregir una actividad ya hecha? Hoy: la semana en curso y la anterior; lo más antiguo lo corrige quien dirige | Para que las horas reportadas no cambien después |
| 6.6 | Tiempo de guarda de la papelera de la NAS (propuesta: 90 días) | El vaciado automático aún no está hecho |

## 7. Lo que no entra todavía

| Pendiente | Por qué / dónde se hará |
|---|---|
| Copia liviana (720p) de los videos para verlos en el celular, y miniatura de videos y PDF | Necesita instalar en el servidor las herramientas `ffmpeg` y `poppler`. Por ahora el video se reproduce desde el original (va bien en la red interna; pesado con datos móviles). Queda como pendiente de infraestructura de esta fase |
| Retomar una subida después de **cerrar o recargar** la página | Hoy se reanuda sola ante cortes de red mientras la pantalla siga abierta. Lo que quedó a medias se limpia a las 48 horas |
| Etiquetas y buscador de archivos (RF-41) | Segunda parte del módulo de archivos |
| Licencias de música, bancos y tipografías con alerta de vencimiento (RF-42) | Segunda parte del módulo de archivos |
| Carpeta `Material_bruto` (lo que sale de cámara) | Se define junto con el punto 6.1: suele ir en otro volumen de la NAS |
| Vaciado automático de la papelera y revisión nocturna de que cada archivo sigue en su lugar | Tareas programadas (Fase 4) |
| Talentos elegidos desde un directorio (con su autorización de uso de imagen) | Llega con el módulo Directorio. Por ahora se escriben a mano en la actividad |
| Calendario mensual y reporte del día | Fase 4. La vista semanal de Actividades ya cubre el plan de grabaciones |
| Avisos (pieza subida, grabación programada para mañana) | Fase 4 |

## 8. Notas técnicas

- Tablas usadas (ya existían en el esquema): `dam.almacen`, `dam.archivo`, `flujo.etapa_version_archivo`, `tic.ticket_archivo`, `flujo.aprobacion.evidencia_archivo_id`, `ops.actividad`, `ops.actividad_participante`, `cat.tipo_actividad`, `cat.lugar`. **No hay migraciones nuevas.**
- Variable nueva en `.env`: `ARCHIVOS_DIR` (carpeta donde el servidor guarda los archivos). El usuario y la contraseña de la NAS **no** van ahí: los guarda Windows (`cmdkey`).
- La subida va por partes de 8 MB; si una parte falla se reintenta y se continúa desde lo último recibido. Al terminar se comprueba el tamaño y se calcula la huella SHA-256.
- Carpetas que administra el sistema dentro de la raíz: `_subiendo` (partes en curso), `_vistas` (miniaturas) y `_papelera`. Nadie debe mover ni renombrar a mano lo que hay en `Sistema`.
- Dependencia nueva del servidor: `sharp` (miniaturas de imágenes).
- Servicios: `backend/src/services/archivo.service.ts` y `actividad.service.ts`. Pruebas: `backend/tests/fase3.test.ts`.
- Pantallas nuevas: Actividades y Archivos (NAS). Zona de archivos en el detalle del trabajo, en la revisión, en Por aprobar y en la solicitud.
- Corrección de la Fase 2 incluida: en trabajos sin solicitud ya se puede registrar la conformidad que dio otra persona (punto 3.5).
