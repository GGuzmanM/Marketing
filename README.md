# Sistema de Gestión de Marketing · Limablue

Sistema propio del área de Marketing, desarrollado por el Área de TI. Reemplaza al sistema anterior
(carpeta `marketing_systems`, que queda solo como referencia) y a Notion.

El plan, los flujos y los requerimientos están en `docs/00_plan_y_requerimientos.md`.
El detalle de la base de datos está en `docs/03_diccionario_datos.md`.
La carpeta `docs/` es documentación interna y no se sube al repositorio: la guarda el Área de TI.

## Organización (MVC)

```
Sistema Marketing/
├── backend/                 Servidor (Node + TypeScript + Express)
│   ├── src/
│   │   ├── config/          Variables de entorno, conexión e instalación de la base
│   │   ├── routes/          Direcciones de la API (/api/auth, /api/tickets, ...)
│   │   ├── controllers/     Reciben el pedido, validan los datos y responden
│   │   ├── services/        Reglas del negocio (sesión, solicitudes, usuarios)
│   │   ├── models/          Lectura y escritura en la base (solo SQL)
│   │   ├── middlewares/     Sesión, permisos, límite de intentos y errores
│   │   ├── utils/           Seguridad (contraseñas, tokens) y errores
│   │   ├── scripts/         Instalar la base y crear la cuenta de administrador
│   │   ├── app.ts           Arma la aplicación
│   │   └── server.ts        Arranque
│   └── tests/               Pruebas automáticas de la API
├── frontend/                Pantallas (React, instalable en el celular)
│   ├── public/              Íconos, manifest y service worker
│   └── src/
│       ├── pages/           Una pantalla por módulo
│       ├── components/      Piezas reutilizables (menú, campos, estados)
│       ├── services/        Comunicación con el servidor y sesión
│       └── styles/          Colores y estilos
├── database/
│   ├── 01_esquema.sql       Crea la base (13 grupos, 56 tablas, auditoría)
│   ├── 02_datos_iniciales.sql  Roles, permisos, catálogos y flujos
│   ├── migraciones/         Cambios futuros, numerados (001_..., 002_...)
│   └── herramientas/        Prueba de la base y generación del diccionario
├── docs/                    Plan, diccionario, manuales y generadores (no se sube al repositorio)
├── Dockerfile, docker-compose.yml   Instalación en el equipo servidor
└── .env.example             Modelo de configuración (sin claves)
```

## Primeros pasos (desarrollo)

Requiere Node 22 o superior.

```powershell
npm install
npm run dev
```

- Pantallas: http://localhost:5173 (si el puerto está ocupado, Vite usa el siguiente).
- API: http://localhost:3000/api/salud

Sin `.env`, el sistema usa una **base local de desarrollo** (carpeta `datos_locales/`, no se sube al repositorio)
y la crea sola la primera vez. Para usar PostgreSQL, copiar `.env.example` como `.env` y completar `DATABASE_URL`.

Crear la primera cuenta (muestra una contraseña temporal una sola vez; se cambia al primer ingreso):

```powershell
npm run db:crear-admin -- --usuario cguzman --nombres "Carlos" --apellidos "Guzmán"
```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor y pantallas en modo desarrollo |
| `npm test` | Pruebas automáticas de la API |
| `npm run typecheck` | Revisión de tipos (backend y frontend) |
| `npm run build` | Compila pantallas y servidor |
| `npm start` | Corre la versión compilada (sirve también las pantallas) |
| `npm run db:instalar` | Crea la base si está vacía y aplica migraciones pendientes |
| `npm run db:crear-admin` | Crea una cuenta de Administrador TI |
| `npm run db:crear-usuario` | Crea la cuenta de una persona del equipo, con su área y roles (`--usuario --nombres --apellidos --area --roles`) |
| `npm run db:probar` | Prueba las reglas de la base (triggers, bloqueos) |
| `npm run nas:probar` | Comprueba que el servidor puede escribir en la carpeta de archivos (la NAS) y explica qué falta si no puede |
| `npm run pruebas` | Abre un ambiente de pruebas aparte en `http://localhost:3100`, con cuentas y datos ficticios (solicitudes, trabajos, archivos y actividades en todos los estados). Usa su propia base y carpeta en `datos_locales/pruebas`: no toca la base real ni la NAS. Las cuentas quedan en `datos_locales/pruebas/ACCESOS.txt`. Con `-- --reiniciar` borra lo de pruebas y lo carga de nuevo |

## Archivos en la NAS

Las personas solo arrastran su archivo en el navegador. El archivo llega al servidor y **el servidor** lo guarda
en la NAS, en la carpeta que corresponde (`Sistema\{año}\{área}\{código}_{título}\{n}_{etapa}\v{n}\`) y con el
nombre ordenado. Ninguna PC del equipo necesita la clave de la NAS para subir.

Sin configurar nada, los archivos van a `datos_locales/archivos` (sirve para desarrollo y pruebas). Para usar la NAS,
en el equipo donde corre el sistema y con la **misma cuenta de Windows que lo ejecuta**:

1. Si esa cuenta ya abre la carpeta de la NAS en el Explorador sin que Windows pida la clave, la credencial ya está
   guardada y este paso no hace falta. Si la pide, guardarla en Windows (la guarda él; el sistema nunca la ve):

   ```powershell
   cmdkey /add:192.168.0.100 /user:USUARIO_DE_LA_NAS /pass
   ```

2. Comprobar en el Explorador que la carpeta abre y deja crear un archivo.
3. En `.env`, poner `ARCHIVOS_DIR=\\192.168.0.100\mktg\Sistema` (el nombre real del recurso compartido) y reiniciar.
4. Verificar con `npm run nas:probar` o, dentro del sistema, en **Archivos (NAS)** → *Probar ahora*.

El usuario y la contraseña de la NAS no se escriben en `.env` ni en ningún archivo del proyecto. Lo que hay dentro de
`Sistema` lo administra el sistema: no se mueve ni se renombra a mano (hay un `LEEME.txt` en cada carpeta de trabajo).

## Cambios en la base de datos

`01_esquema.sql` y `02_datos_iniciales.sql` solo se usan para instalar una base vacía. Todo cambio posterior
va en un archivo nuevo dentro de `database/migraciones/` (por ejemplo `001_agregar_campo_x.sql`).
`npm run db:instalar` aplica los que falten, en orden, y los registra en `public.migracion_aplicada`.

## Avance

| Fase | Estado |
|---|---|
| 1. Base: usuarios, sesión, catálogos, auditoría, formulario de solicitudes | Lista para validar (ver `docs/validacion_fase1.md`) |
| 2. Flujos de Audiovisual y Diseño, versiones y aprobaciones | Lista para validar (ver `docs/validacion_fase2.md`). Falta el editor de flujos en pantalla |
| 3. Archivos en la NAS y actividades | Lista para validar (ver `docs/validacion_fase3.md`). Faltan la copia liviana de video, etiquetas y licencias |
| 4. Operación: filtros, reporte del día, avisos, Compras | Pendiente |
