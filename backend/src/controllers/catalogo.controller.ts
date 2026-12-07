import type { Request, Response } from 'express';
import * as Catalogos from '../services/catalogo.service.js';

export async function formulario(_req: Request, res: Response) {
  res.json(await Catalogos.catalogosFormulario());
}

export async function internos(_req: Request, res: Response) {
  res.json(await Catalogos.catalogosInternos());
}
