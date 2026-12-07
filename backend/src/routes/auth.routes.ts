import { Router } from 'express';
import * as C from '../controllers/auth.controller.js';
import { requiereSesionAunTemporal } from '../middlewares/sesion.js';
import { limitador } from '../middlewares/limitador.js';

export const rutasAuth = Router();

rutasAuth.post('/login', limitador('login', 20, 5), C.login);
rutasAuth.post('/logout', C.logout);
rutasAuth.get('/yo', requiereSesionAunTemporal, C.yo);
rutasAuth.post('/cambiar-contrasena', requiereSesionAunTemporal, limitador('cambio', 10, 5), C.cambiarContrasena);
