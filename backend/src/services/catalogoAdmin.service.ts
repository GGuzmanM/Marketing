import { bd, conContexto } from '../config/db.js';
import * as Cat from '../models/catalogoAdmin.model.js';
import { invalido, noEncontrado, prohibido } from '../utils/errores.js';

export interface Editor { id: number; permisos: string[]; ip: string | null }

/** Catálogos que cualquier miembro del equipo puede ampliar (RF-10: lugares). */
const ABIERTOS_AL_EQUIPO = new Set(['lugar']);

function definicion(clave: string) {
  const d = Cat.CATALOGOS[clave];
  if (!d) throw noEncontrado('No existe ese catálogo.');
  return d;
}

function puedeEditar(e: Editor, clave: string) {
  return e.permisos.includes('catalogo.gestionar') || (ABIERTOS_AL_EQUIPO.has(clave) && e.permisos.includes('trabajo.crear'));
}

/** Lista de catálogos, la definición de sus campos (para armar las pantallas) y cuántos registros tiene cada uno. */
export async function definiciones(e: Editor) {
  const db = bd();
  const lista = [];
  // Uno por uno: la base local trabaja con una sola conexión
  for (const d of Object.values(Cat.CATALOGOS)) {
    lista.push({ ...d, tabla: undefined, editable: puedeEditar(e, d.clave), ...(await Cat.contar(db, d)) });
  }
  return lista;
}

export async function listar(clave: string, soloActivos: boolean) {
  const d = definicion(clave);
  const db = bd();
  const filas = await Cat.listar(db, d, soloActivos);
  // Opciones para los campos que apuntan a otro catálogo
  const refs: Record<string, { id: number; nombre: string }[]> = {};
  for (const campo of d.campos.filter(c => c.tipo === 'referencia')) {
    const r = Cat.CATALOGOS[campo.ref!];
    refs[campo.ref!] ??= (await Cat.listar(db, r, false)).map(f => ({ id: f.id as number, nombre: f.nombre as string }));
  }
  return { filas, referencias: refs };
}

/** Convierte y valida lo recibido según la definición. Solo pasan columnas conocidas. */
function valores(d: Cat.DefinicionCatalogo, datos: Record<string, unknown>, esNuevo: boolean) {
  const v: Record<string, unknown> = {};
  for (const campo of d.campos) {
    if (!(campo.nombre in datos)) {
      if (esNuevo && campo.requerido) throw invalido(`Falta "${campo.etiqueta}".`);
      continue;
    }
    if (campo.fijo && !esNuevo) continue;
    const bruto = datos[campo.nombre];
    const vacio = bruto === null || bruto === undefined || (typeof bruto === 'string' && !bruto.trim());
    if (vacio) {
      if (campo.requerido) throw invalido(`Falta "${campo.etiqueta}".`);
      v[campo.nombre] = campo.tipo === 'booleano' ? false : campo.tipo === 'lista' ? [] : campo.tipo === 'entero' ? 0 : null;
      continue;
    }
    switch (campo.tipo) {
      case 'texto': case 'texto_largo': {
        if (typeof bruto !== 'string' && typeof bruto !== 'number') throw invalido(`"${campo.etiqueta}" debe ser texto.`);
        const t = String(bruto).trim();
        if (t.length > (campo.tipo === 'texto' ? 150 : 2000)) throw invalido(`"${campo.etiqueta}" es demasiado largo.`);
        v[campo.nombre] = campo.nombre === 'codigo' ? t.toUpperCase() : t;
        if (campo.nombre === 'codigo' && !/^[A-Z0-9_]{2,30}$/.test(v.codigo as string)) {
          throw invalido('El código solo lleva letras, números y guion bajo (2 a 30).');
        }
        break;
      }
      case 'entero': case 'referencia': {
        if (typeof bruto === 'boolean' || typeof bruto === 'object') throw invalido(`"${campo.etiqueta}" no es válido.`);
        const n = Number(bruto);
        const max = campo.tipo === 'entero' ? 32767 : Number.MAX_SAFE_INTEGER;
        if (!Number.isInteger(n) || n < 0 || n > max || (campo.tipo === 'referencia' && n === 0)) {
          throw invalido(`"${campo.etiqueta}" no es válido.`);
        }
        v[campo.nombre] = n;
        break;
      }
      case 'booleano':
        if (typeof bruto !== 'boolean' && bruto !== 'true' && bruto !== 'false') {
          throw invalido(`"${campo.etiqueta}" no es válido.`);
        }
        v[campo.nombre] = bruto === true || bruto === 'true';
        break;
      case 'opcion':
        if (typeof bruto !== 'string' || !campo.opciones!.some(o => o.valor === bruto)) {
          throw invalido(`Elija una opción válida en "${campo.etiqueta}".`);
        }
        v[campo.nombre] = bruto;
        break;
      case 'lista': {
        if (!Array.isArray(bruto) && typeof bruto !== 'string') throw invalido(`"${campo.etiqueta}" debe ser una lista.`);
        const items = (Array.isArray(bruto) ? bruto : bruto.split(','))
          .map(x => (typeof x === 'string' || typeof x === 'number' ? String(x).trim().toLowerCase().replace(/^\./, '') : ''))
          .filter(Boolean);
        if (items.length > 100) throw invalido(`"${campo.etiqueta}" tiene demasiados elementos.`);
        v[campo.nombre] = [...new Set(items)];
        break;
      }
      case 'color':
        if (typeof bruto !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(bruto)) throw invalido('El color debe tener la forma #1F4E79.');
        v[campo.nombre] = bruto;
        break;
    }
  }
  return v;
}

export function crear(e: Editor, clave: string, datos: Record<string, unknown>) {
  const d = definicion(clave);
  if (!puedeEditar(e, clave)) throw prohibido();
  const v = valores(d, datos, true);
  return conContexto({ usuarioId: e.id, ip: e.ip }, async c => ({ id: await Cat.crear(c, d, v) }));
}

export function actualizar(e: Editor, clave: string, id: number, datos: Record<string, unknown>) {
  const d = definicion(clave);
  if (!puedeEditar(e, clave)) throw prohibido();
  const v = valores(d, datos, false);
  if (clave === 'area' && v.area_padre_id === id) throw invalido('Un área no puede pertenecer a sí misma.');
  // Activar o desactivar: cambia lo que se ofrece en formularios, pero conserva el historial
  if (typeof datos.activo === 'boolean') {
    if (!e.permisos.includes('catalogo.gestionar')) throw prohibido('Solo TI puede desactivar registros de catálogos.');
    v.activo = datos.activo;
  }
  return conContexto({ usuarioId: e.id, ip: e.ip }, async c => {
    if (!(await Cat.buscar(c, d, id))) throw noEncontrado('No existe ese registro.');
    if (clave === 'area' && typeof v.area_padre_id === 'number' && (await Cat.areaDesciendeDe(c, v.area_padre_id, id))) {
      throw invalido('Esa área es una subárea de la que está editando: quedarían una dentro de la otra.');
    }
    await Cat.actualizar(c, d, id, v);
  });
}
