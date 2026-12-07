import { Router } from 'express';
import * as C from '../controllers/trabajo.controller.js';
import { requierePermiso, requiereSesion } from '../middlewares/sesion.js';

export const rutasTrabajos = Router();
const ver = requierePermiso('trabajo.ver');

rutasTrabajos.get('/', ver, C.listar);
rutasTrabajos.post('/', requierePermiso('trabajo.crear'), C.crear);
rutasTrabajos.get('/opciones', ver, C.opciones);
rutasTrabajos.get('/resumen', ver, C.resumen);
rutasTrabajos.get('/pendientes', ver, C.pendientes);
rutasTrabajos.get('/guiones', ver, C.guiones);
rutasTrabajos.get('/:codigo', ver, C.detalle);
// En lo que sigue, el servicio revisa quién puede: participante, quien coordina, aprobador del nivel, etc.
rutasTrabajos.put('/:codigo', requiereSesion, C.editar);
rutasTrabajos.post('/:codigo/acciones/:accion', requiereSesion, C.accion);
rutasTrabajos.put('/:codigo/etapas/:etapaId', requiereSesion, C.asignarEtapa);
rutasTrabajos.post('/:codigo/etapas/:etapaId/terminar', requiereSesion, C.terminarEtapa);
rutasTrabajos.post('/:codigo/etapas/:etapaId/omitir', requiereSesion, C.omitirEtapa);
rutasTrabajos.put('/:codigo/versiones/:versionId', requiereSesion, C.guardarVersion);
rutasTrabajos.post('/:codigo/versiones/:versionId/decision', ver, C.decidir);
rutasTrabajos.post('/:codigo/comentarios', ver, C.comentar);
