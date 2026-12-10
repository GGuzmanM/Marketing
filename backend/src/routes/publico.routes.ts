import { Router } from 'express';
import * as Catalogos from '../controllers/catalogo.controller.js';
import * as Tickets from '../controllers/ticket.controller.js';
import { limitador } from '../middlewares/limitador.js';
import { soloRedInterna } from '../middlewares/redInterna.js';

/** Rutas sin iniciar sesión: formulario de solicitudes de la red interna. */
export const rutasPublicas = Router();

rutasPublicas.use(soloRedInterna);
rutasPublicas.get('/catalogos', Catalogos.formulario);
rutasPublicas.post('/solicitudes', limitador('solicitud', 10, 10), Tickets.crearPublica);
rutasPublicas.get('/solicitudes/:codigo', limitador('consulta', 60, 5), Tickets.consultarPublica);
rutasPublicas.post('/solicitudes/:codigo/validacion', limitador('validacion', 10, 10), Tickets.validarPublica);
// Con su enlace personal, el solicitante adjunta una imagen de referencia o responde lo que se le preguntó
rutasPublicas.post('/solicitudes/:codigo/adjuntos', limitador('adjunto', 30, 10), Tickets.adjuntarPublica);
rutasPublicas.post('/solicitudes/:codigo/respuesta', limitador('respuesta', 10, 10), Tickets.responderPublica);
