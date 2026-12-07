import { Router } from 'express';
import * as C from '../controllers/actividad.controller.js';
import { requierePermiso } from '../middlewares/sesion.js';

export const rutasActividades = Router();
const ver = requierePermiso('trabajo.ver');
const registrar = requierePermiso('actividad.registrar');

rutasActividades.get('/', ver, C.listar);
rutasActividades.get('/opciones', ver, C.opciones);
rutasActividades.post('/', registrar, C.crear);
// El servicio revisa además que sea de quien participa o de quien dirige el equipo
rutasActividades.put('/:id', registrar, C.editar);
