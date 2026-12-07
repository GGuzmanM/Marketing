import { Router } from 'express';
import * as C from '../controllers/archivo.controller.js';
import { requierePermiso, requiereSesion } from '../middlewares/sesion.js';

export const rutasArchivos = Router();
const subir = requierePermiso('archivo.subir');

// Estado del almacén (NAS): lo consulta TI
rutasArchivos.get('/almacen', requierePermiso('usuario.gestionar'), C.almacen);

// Subida por partes: se puede reanudar si se corta la red
rutasArchivos.post('/subidas', subir, C.iniciar);
rutasArchivos.get('/subidas/:uuid', subir, C.estado);
rutasArchivos.put('/subidas/:uuid', subir, C.parte);
rutasArchivos.post('/subidas/:uuid/terminar', subir, C.terminar);
rutasArchivos.delete('/subidas/:uuid', subir, C.cancelar);

// Ver y descargar: el servicio revisa que la persona pueda ver el trabajo o la solicitud del archivo
rutasArchivos.get('/:uuid', requiereSesion, C.ver);
rutasArchivos.get('/:uuid/miniatura', requiereSesion, C.miniatura);
rutasArchivos.delete('/:uuid', requiereSesion, C.eliminar);
