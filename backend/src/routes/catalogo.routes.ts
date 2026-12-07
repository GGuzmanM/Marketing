import { Router } from 'express';
import * as C from '../controllers/catalogo.controller.js';
import * as A from '../controllers/catalogoAdmin.controller.js';
import { requiereSesion } from '../middlewares/sesion.js';

export const rutasCatalogos = Router();

rutasCatalogos.get('/', requiereSesion, C.internos);
// Administración (quién puede editar cada catálogo lo decide el servicio)
rutasCatalogos.get('/admin', requiereSesion, A.definiciones);
rutasCatalogos.get('/admin/:clave', requiereSesion, A.listar);
rutasCatalogos.post('/admin/:clave', requiereSesion, A.crear);
rutasCatalogos.put('/admin/:clave/:id', requiereSesion, A.actualizar);
