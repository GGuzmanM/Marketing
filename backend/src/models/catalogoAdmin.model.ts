import type { Consulta } from '../config/db.js';

/**
 * Catálogos que se administran desde el sistema (RF-10). Cada definición es una
 * lista cerrada: solo estas tablas y columnas pueden leerse o cambiarse desde aquí.
 */
export type TipoCampo = 'texto' | 'texto_largo' | 'entero' | 'booleano' | 'opcion' | 'referencia' | 'lista' | 'color';

export interface Campo {
  nombre: string;
  etiqueta: string;
  tipo: TipoCampo;
  requerido?: boolean;
  opciones?: { valor: string; etiqueta: string }[];
  /** Para 'referencia': catálogo al que apunta. */
  ref?: string;
  /** No se puede cambiar después de crear (por ejemplo el código, que usan otros registros). */
  fijo?: boolean;
}

export interface DefinicionCatalogo {
  clave: string;
  tabla: string;
  titulo: string;
  descripcion: string;
  campos: Campo[];
  orden: string;
}

const op = (...pares: [string, string][]) => pares.map(([valor, etiqueta]) => ({ valor, etiqueta }));
const codigo: Campo = { nombre: 'codigo', etiqueta: 'Código', tipo: 'texto', requerido: true, fijo: true };
const nombre: Campo = { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true };

export const CATALOGOS: Record<string, DefinicionCatalogo> = {
  area: {
    clave: 'area', tabla: 'cat.area', titulo: 'Áreas', orden: 'orden, nombre',
    descripcion: 'Áreas de la empresa que piden trabajos. Marketing y sus subáreas atienden.',
    campos: [codigo, nombre,
      { nombre: 'area_padre_id', etiqueta: 'Pertenece a', tipo: 'referencia', ref: 'area' },
      { nombre: 'es_marketing', etiqueta: 'Es Marketing (atiende trabajos)', tipo: 'booleano' },
      { nombre: 'orden', etiqueta: 'Orden', tipo: 'entero' }],
  },
  sede: {
    clave: 'sede', tabla: 'cat.sede', titulo: 'Sedes', orden: 'nombre',
    descripcion: 'Sedes de atención, taller y oficinas.',
    campos: [codigo, nombre,
      { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'opcion', requerido: true,
        opciones: op(['atencion', 'Atención'], ['taller', 'Taller'], ['administrativa', 'Administrativa']) },
      { nombre: 'direccion', etiqueta: 'Dirección', tipo: 'texto' }],
  },
  lugar: {
    clave: 'lugar', tabla: 'cat.lugar', titulo: 'Lugares', orden: 'nombre',
    descripcion: 'Lugares de grabaciones, eventos y activaciones. Cualquier miembro del equipo puede agregar uno.',
    campos: [nombre,
      { nombre: 'direccion', etiqueta: 'Dirección', tipo: 'texto' },
      { nombre: 'distrito', etiqueta: 'Distrito', tipo: 'texto' },
      { nombre: 'sede_id', etiqueta: 'Sede (si es una)', tipo: 'referencia', ref: 'sede' }],
  },
  tipo_pieza: {
    clave: 'tipo_pieza', tabla: 'cat.tipo_pieza', titulo: 'Tipos de pieza', orden: 'orden, nombre',
    descripcion: 'Lo que produce Marketing: paneles, posts, videos, etc.',
    campos: [
      { nombre: 'area_id', etiqueta: 'Subárea que lo produce', tipo: 'referencia', ref: 'area', requerido: true },
      { nombre: 'grupo', etiqueta: 'Grupo', tipo: 'opcion', requerido: true,
        opciones: op(['impreso', 'Impreso'], ['digital', 'Digital'], ['presentacion', 'Presentación'],
          ['formato_area', 'Formato de área'], ['video', 'Video']) },
      codigo, nombre,
      { nombre: 'extensiones_sugeridas', etiqueta: 'Extensiones sugeridas (separadas por coma)', tipo: 'lista' },
      { nombre: 'orden', etiqueta: 'Orden', tipo: 'entero' }],
  },
  canal: {
    clave: 'canal', tabla: 'cat.canal', titulo: 'Canales', orden: 'nombre',
    descripcion: 'Dónde se publica una pieza.',
    campos: [codigo, nombre,
      { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'opcion', requerido: true,
        opciones: op(['red_social', 'Red social'], ['web', 'Web'], ['mensajeria', 'Mensajería'],
          ['impreso', 'Impreso'], ['pantalla', 'Pantalla'], ['otro', 'Otro']) }],
  },
  tipo_actividad: {
    clave: 'tipo_actividad', tabla: 'cat.tipo_actividad', titulo: 'Tipos de actividad', orden: 'nombre',
    descripcion: 'Actividades del calendario (grabación, evento, reunión...).',
    campos: [codigo, nombre,
      { nombre: 'area_id', etiqueta: 'Área', tipo: 'referencia', ref: 'area' },
      { nombre: 'requiere_lugar', etiqueta: 'Pide lugar', tipo: 'booleano' },
      { nombre: 'color', etiqueta: 'Color', tipo: 'color' }],
  },
  motivo: {
    clave: 'motivo', tabla: 'cat.motivo', titulo: 'Motivos', orden: 'tipo, nombre',
    descripcion: 'Motivos frecuentes de corrección, rechazo o descarte.',
    campos: [
      { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'opcion', requerido: true, fijo: true,
        opciones: op(['correccion', 'Corrección'], ['rechazo', 'Rechazo'], ['descarte', 'Descarte']) },
      nombre],
  },
  tipo_requerimiento: {
    clave: 'tipo_requerimiento', tabla: 'cat.tipo_requerimiento', titulo: 'Tipos de requerimiento', orden: 'nombre',
    descripcion: 'Lo que Marketing pide a Compras.',
    campos: [codigo, nombre, { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'texto_largo' }],
  },
};

const columnas = (d: DefinicionCatalogo) => ['id', ...d.campos.map(c => c.nombre), 'activo'].join(', ');

export async function listar(c: Consulta, d: DefinicionCatalogo, soloActivos: boolean) {
  const { rows } = await c.query<Record<string, unknown>>(
    `select ${columnas(d)} from ${d.tabla} ${soloActivos ? 'where activo' : ''} order by ${d.orden}`,
  );
  return rows;
}

/** Cuántos registros tiene el catálogo y cuántos están activos (para el resumen de la pantalla). */
export async function contar(c: Consulta, d: DefinicionCatalogo) {
  const { rows } = await c.query<{ total: number; activos: number }>(
    `select count(*)::int as total, (count(*) filter (where activo))::int as activos from ${d.tabla}`,
  );
  return rows[0];
}

export async function buscar(c: Consulta, d: DefinicionCatalogo, id: number) {
  const { rows } = await c.query<Record<string, unknown>>(`select ${columnas(d)} from ${d.tabla} where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function crear(c: Consulta, d: DefinicionCatalogo, valores: Record<string, unknown>) {
  const cols = Object.keys(valores);
  const { rows } = await c.query<{ id: number }>(
    `insert into ${d.tabla} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    cols.map(k => valores[k]),
  );
  return rows[0].id;
}

export async function actualizar(c: Consulta, d: DefinicionCatalogo, id: number, valores: Record<string, unknown>) {
  const cols = Object.keys(valores);
  if (!cols.length) return;
  await c.query(
    `update ${d.tabla} set ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`,
    [id, ...cols.map(k => valores[k])],
  );
}

/** ¿El área `areaId` está dentro (a cualquier nivel) del área `ancestroId`? Evita ciclos en el árbol de áreas. */
export async function areaDesciendeDe(c: Consulta, areaId: number, ancestroId: number) {
  const { rows } = await c.query(
    `with recursive arriba as (
       select id, area_padre_id, 1 as nivel from cat.area where id = $1
       union all
       select a.id, a.area_padre_id, arriba.nivel + 1 from cat.area a join arriba on a.id = arriba.area_padre_id where arriba.nivel < 50
     ) select 1 from arriba where id = $2 limit 1`,
    [areaId, ancestroId]);
  return rows.length > 0;
}
