import { Router } from 'express';
import * as C from '../controllers/usuario.controller.js';
import { requierePermiso } from '../middlewares/sesion.js';

export const rutasUsuarios = Router();
const gestionar = requierePermiso('usuario.gestionar');

rutasUsuarios.get('/', gestionar, C.listar);
rutasUsuarios.post('/', gestionar, C.crear);
rutasUsuarios.get('/opciones', gestionar, C.opciones);
rutasUsuarios.get('/:id', gestionar, C.detalle);
rutasUsuarios.put('/:id', gestionar, C.actualizar);
rutasUsuarios.post('/:id/cuenta', gestionar, C.crearCuenta);
rutasUsuarios.post('/:id/cuenta/estado', gestionar, C.estadoCuenta);
rutasUsuarios.post('/:id/roles', gestionar, C.asignarRol);
rutasUsuarios.post('/:id/roles/:asignacion/retirar', gestionar, C.retirarRol);
rutasUsuarios.post('/:id/reiniciar-contrasena', gestionar, C.reiniciarContrasena);
rutasUsuarios.post('/:id/desbloquear', gestionar, C.desbloquear);

export const rutasDelegaciones = Router();
const delegar = requierePermiso('usuario.gestionar', 'ticket.aprobar');

rutasDelegaciones.get('/', delegar, C.listarDelegaciones);
rutasDelegaciones.post('/', delegar, C.crearDelegacion);
rutasDelegaciones.post('/:id/anular', delegar, C.anularDelegacion);
