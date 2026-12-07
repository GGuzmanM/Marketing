import { Router } from 'express';
import * as C from '../controllers/auditoria.controller.js';
import { requierePermiso } from '../middlewares/sesion.js';

export const rutasAuditoria = Router();
rutasAuditoria.use(requierePermiso('auditoria.ver'));

rutasAuditoria.get('/opciones', C.opciones);
rutasAuditoria.get('/cambios', C.cambios);
rutasAuditoria.get('/eventos', C.eventos);
