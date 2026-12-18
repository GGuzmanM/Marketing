import { Router } from 'express';
import * as C from '../controllers/reporte.controller.js';
import { requierePermiso } from '../middlewares/sesion.js';

export const rutasReportes = Router();
// Cada persona puede ver su propio resumen; el de los demás exige reporte.ver (lo revisa el servicio)
const propio = requierePermiso('trabajo.ver', 'reporte.ver');

rutasReportes.get('/personas', propio, C.personas);
rutasReportes.get('/equipo', requierePermiso('reporte.ver'), C.equipo);
rutasReportes.get('/personas/:id', propio, C.dePersona);
