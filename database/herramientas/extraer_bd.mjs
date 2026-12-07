// Extrae la estructura de la BD (y datos iniciales) a JSON para generar la documentación en Word
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const [dir, salida] = process.argv.slice(2);
const db = new PGlite();
await db.exec(readFileSync(`${dir}/01_esquema.sql`, 'utf8'));
await db.exec(readFileSync(`${dir}/02_datos_iniciales.sql`, 'utf8'));
for (const f of readdirSync(`${dir}/migraciones`).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(`${dir}/migraciones/${f}`, 'utf8'));
}
const q = async (s, p) => (await db.query(s, p)).rows;
const ORDEN = ['seg', 'cat', 'tic', 'flujo', 'ops', 'dam', 'pub', 'compras', 'dir', 'notif', 'cfg', 'aud', 'rep'];

const esquemas = await q(`select n.nspname esquema, obj_description(n.oid,'pg_namespace') descr
  from pg_namespace n where n.nspname = any($1)`, [ORDEN]);
esquemas.sort((a, b) => ORDEN.indexOf(a.esquema) - ORDEN.indexOf(b.esquema));

const tablas = await q(`select n.nspname esquema, c.relname tabla, c.relkind tipo, obj_description(c.oid,'pg_class') descr, c.oid::int oid
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','v') and n.nspname = any($1) order by n.nspname, c.relkind, c.relname`, [ORDEN]);

const columnas = await q(`select a.attrelid::int oid, a.attnum, a.attname col, format_type(a.atttypid, a.atttypmod) tipo,
       a.attnotnull nn, pg_get_expr(d.adbin, d.adrelid) defecto, a.attidentity ident, col_description(a.attrelid, a.attnum) descr
  from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
 where a.attnum > 0 and not a.attisdropped order by a.attrelid, a.attnum`);

const restr = await q(`select con.conrelid::int oid, con.contype tipo, con.conname nombre, pg_get_constraintdef(con.oid) def,
       con.conkey, con.confrelid::regclass::text ref, con.confkey
  from pg_constraint con where con.conrelid <> 0`);

const uniqIdx = await q(`select i.indrelid::int oid, pg_get_indexdef(i.indexrelid) def
  from pg_index i where i.indisunique and not i.indisprimary
   and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid)`);

const trig = await q(`select t.tgrelid::int oid, t.tgname nombre, p.proname funcion
  from pg_trigger t join pg_proc p on p.oid=t.tgfoid where not t.tgisinternal order by t.tgname`);

const funciones = await q(`select n.nspname esquema, p.proname nombre, obj_description(p.oid,'pg_proc') descr
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname = any($1) order by 1,2`, [ORDEN]);

const indices = await q(`select count(*)::int n from pg_indexes where schemaname = any($1)`, [ORDEN]);

const attname = async (oid, num) => (await q(`select attname from pg_attribute where attrelid=$1 and attnum=$2`, [oid, num]))[0].attname;
const regoid = async r => (await q(`select $1::regclass::oid::int o`, [r]))[0].o;

const out = { esquemas, tablas: [], funciones, total_indices: indices[0].n };
for (const t of tablas) {
  const cols = [];
  for (const c of columnas.filter(c => c.oid === t.oid)) {
    const marcas = new Set(); let fk = null;
    for (const r of restr.filter(r => r.oid === t.oid && (r.conkey || []).includes(c.attnum))) {
      if (r.tipo === 'p') marcas.add('PK');
      if (r.tipo === 'u' && r.conkey.length === 1) marcas.add('UQ');
      if (r.tipo === 'f') { marcas.add('FK'); const i = r.conkey.indexOf(c.attnum); fk = `${r.ref}.${await attname(await regoid(r.ref), r.confkey[i])}`; }
    }
    cols.push({ col: c.col, tipo: c.tipo, nulo: !c.nn, defecto: c.ident ? 'identity' : c.defecto, marcas: [...marcas], fk, descr: c.descr });
  }
  out.tablas.push({
    esquema: t.esquema, tabla: t.tabla, vista: t.tipo === 'v', descr: t.descr, columnas: cols,
    checks: restr.filter(r => r.oid === t.oid && r.tipo === 'c').map(r => r.def),
    unicos: [...restr.filter(r => r.oid === t.oid && r.tipo === 'u' && r.conkey.length > 1).map(r => r.def),
             ...uniqIdx.filter(u => u.oid === t.oid).map(u => u.def.replace(/^CREATE UNIQUE INDEX \S+ ON \S+ USING btree /, ''))],
    triggers: trig.filter(x => x.oid === t.oid).map(x => ({ nombre: x.nombre, funcion: x.funcion })),
  });
}

// Datos iniciales
out.semilla = {
  roles: await q(`select r.codigo, r.nombre, r.descripcion, count(rp.*)::int permisos from seg.rol r left join seg.rol_permiso rp on rp.rol_id=r.id group by r.id order by r.id`),
  permisos: (await q(`select count(*)::int n from seg.permiso`))[0].n,
  areas: await q(`select a.nombre, p.nombre padre from cat.area a left join cat.area p on p.id=a.area_padre_id order by a.orden nulls last, a.id`),
  sedes: await q(`select nombre, tipo from cat.sede order by id`),
  tipos_pieza: await q(`select grupo, string_agg(nombre, ', ' order by orden) piezas from cat.tipo_pieza group by grupo order by min(orden)`),
  plantillas: await q(`select p.codigo, p.nombre, array_to_string(p.grupos_pieza, ', ') grupos,
     (select string_agg(e.nombre, ' → ' order by e.orden) from flujo.plantilla_etapa e where e.plantilla_id=p.id) etapas
     from flujo.plantilla p order by p.id`),
  tipos_actividad: await q(`select nombre from cat.tipo_actividad order by id`),
  canales: await q(`select nombre from cat.canal order by id`),
  parametros: await q(`select clave, valor::text valor, descripcion from cfg.parametro order by clave`),
};
writeFileSync(salida, JSON.stringify(out, null, 1));
console.log('tablas', out.tablas.filter(t => !t.vista).length, 'vistas', out.tablas.filter(t => t.vista).length, 'funciones', funciones.length, 'indices', out.total_indices);
