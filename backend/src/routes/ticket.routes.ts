import { Router } from 'express';
import * as C from '../controllers/ticket.controller.js';
import { requierePermiso, requiereSesion } from '../middlewares/sesion.js';

export const rutasTickets = Router();

rutasTickets.get('/', requierePermiso('ticket.ver'), C.listar);
rutasTickets.post('/', requierePermiso('ticket.registrar'), C.registrarInterno);
rutasTickets.get('/:codigo', requierePermiso('ticket.ver'), C.detalle);
// Cada acción revisa en el servicio quién puede hacerla (permiso, delegación o responsable)
rutasTickets.post('/:codigo/acciones/:accion', requiereSesion, C.accion);
