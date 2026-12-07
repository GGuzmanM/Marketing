import { bd } from '../config/db.js';
import * as Catalogo from '../models/catalogo.model.js';

/** Lo que necesita el formulario público de solicitudes. */
export async function catalogosFormulario() {
  const db = bd();
  const [areas, sedes, tiposPieza] = await Promise.all([
    Catalogo.areas(db, true), Catalogo.sedes(db), Catalogo.tiposPieza(db),
  ]);
  return { areas, sedes, tiposPieza };
}

export async function catalogosInternos() {
  const db = bd();
  const [areas, sedes, tiposPieza, responsables] = await Promise.all([
    Catalogo.areas(db, false), Catalogo.sedes(db), Catalogo.tiposPieza(db), Catalogo.responsables(db),
  ]);
  return { areas, sedes, tiposPieza, responsables };
}
