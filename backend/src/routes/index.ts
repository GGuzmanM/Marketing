import { Router } from 'express';
import { bd } from '../config/db.js';
import { rutasAuth } from './auth.routes.js';
import { rutasPublicas } from './publico.routes.js';
import { rutasCatalogos } from './catalogo.routes.js';
import { rutasTickets } from './ticket.routes.js';
import { rutasTrabajos } from './trabajo.routes.js';
import { rutasArchivos } from './archivo.routes.js';
import { rutasActividades } from './actividad.routes.js';
import { rutasAuditoria } from './auditoria.routes.js';
import { rutasReportes } from './reporte.routes.js';
import { rutasDelegaciones, rutasUsuarios } from './usuario.routes.js';

export const rutasApi = Router();

rutasApi.get('/salud', async (_req, res) => {
  try {
    await bd().query('select 1');
    res.json({ ok: true, base: bd().tipo });
  } catch {
    res.status(503).json({ ok: false, mensaje: 'Base de datos no disponible.' });
  }
});

rutasApi.use('/auth', rutasAuth);
rutasApi.use('/publico', rutasPublicas);
rutasApi.use('/catalogos', rutasCatalogos);
rutasApi.use('/tickets', rutasTickets);
rutasApi.use('/trabajos', rutasTrabajos);
rutasApi.use('/archivos', rutasArchivos);
rutasApi.use('/actividades', rutasActividades);
rutasApi.use('/usuarios', rutasUsuarios);
rutasApi.use('/delegaciones', rutasDelegaciones);
rutasApi.use('/auditoria', rutasAuditoria);
rutasApi.use('/reportes', rutasReportes);
