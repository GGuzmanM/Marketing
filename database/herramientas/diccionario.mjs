import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2];
const salida = process.argv[3] ?? dir;
const db = new PGlite();
await db.exec(readFileSync(`${dir}/01_esquema.sql`, 'utf8'));
for (const f of readdirSync(`${dir}/migraciones`).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(`${dir}/migraciones/${f}`, 'utf8'));
}
const q = async s => (await db.query(s)).rows;

const esquemas = await q(`
  select n.nspname as esquema, obj_description(n.oid,'pg_namespace') as descr
    from pg_namespace n
   where n.nspname in ('aud','cfg','seg','cat','tic','flujo','ops','dam','pub','compras','dir','notif','rep')
   order by array_position(array['seg','cat','tic','flujo','ops','dam','pub','compras','dir','notif','cfg','aud','rep'], n.nspname::text)`);

const tablas = await q(`
  select n.nspname esquema, c.relname tabla, c.relkind tipo, obj_description(c.oid,'pg_class') descr, c.oid::int oid
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where c.relkind in ('r','v') and n.nspname in ('aud','cfg','seg','cat','tic','flujo','ops','dam','pub','compras','dir','notif','rep')
   order by n.nspname, c.relkind, c.relname`);

const columnas = await q(`
  select a.attrelid::int oid, a.attnum, a.attname col, format_type(a.atttypid, a.atttypmod) tipo,
         a.attnotnull nn, pg_get_expr(d.adbin, d.adrelid) defecto, a.attidentity ident,
         col_description(a.attrelid, a.attnum) descr
    from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
   where a.attnum > 0 and not a.attisdropped
   order by a.attrelid, a.attnum`);

const restr = await q(`
  select con.conrelid::int oid, con.contype tipo, con.conname nombre, pg_get_constraintdef(con.oid) def,
         con.conkey, con.confrelid::regclass::text ref, con.confkey
    from pg_constraint con where con.conrelid <> 0`);

const uniqIdx = await q(`
  select i.indrelid::int oid, pg_get_indexdef(i.indexrelid) def
    from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace
   where i.indisunique and not i.indisprimary
     and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid)
     and n.nspname in ('seg','cat','tic','flujo','ops','dam','pub','compras','dir','notif','cfg','aud')`);

const trig = await q(`
  select t.tgrelid::int oid, t.tgname nombre, p.proname funcion
    from pg_trigger t join pg_proc p on p.oid=t.tgfoid where not t.tgisinternal`);

const refCol = async (regclass, attnum) =>
  (await db.query(`select attname from pg_attribute where attrelid=$1::regclass and attnum=$2`, [regclass, attnum])).rows[0].attname;

// Mapa de marcas por columna (PK, FK, UQ)
const marcas = {};
const fkMap = {};
for (const r of restr) {
  for (let i = 0; i < (r.conkey || []).length; i++) {
    const k = `${r.oid}:${r.conkey[i]}`;
    marcas[k] ??= new Set();
    if (r.tipo === 'p') marcas[k].add('PK');
    if (r.tipo === 'u' && r.conkey.length === 1) marcas[k].add('UQ');
    if (r.tipo === 'f') {
      marcas[k].add('FK');
      fkMap[k] = `${r.ref}.${await refCol(r.ref, r.confkey[i])}`;
    }
  }
}

const comunes = { id: 'Identificador interno', creado_en: 'Fecha y hora de creación', creado_por: 'Usuario que creó el registro',
  actualizado_en: 'Fecha y hora del último cambio', actualizado_por: 'Usuario que hizo el último cambio' };
for (const c of columnas) c.descr ??= comunes[c.col] ?? null;
const esc = s => (s ?? '').toString().replace(/\|/g, '\\|').replace(/\n/g, ' ');
let md = `# Diccionario de datos — Sistema de Marketing Limablue

Generado automáticamente desde la base de datos (\`01_esquema.sql\` + \`migraciones/\`).
Si cambia el esquema, se vuelve a generar.

**Leyenda:** PK = llave primaria · FK = llave foránea (apunta a otra tabla) · UQ = valor único · Nulo "No" = obligatorio.

**Columnas comunes de auditoría** (en casi todas las tablas, no se repiten en la explicación):
\`creado_en\`, \`creado_por\` (quién y cuándo creó la fila), \`actualizado_en\`, \`actualizado_por\` (último cambio, lo llena un trigger).
Además, cada alta, cambio y baja queda en \`aud.registro_cambio\` con el antes y el después.

## Índice
`;
for (const e of esquemas) {
  const ts = tablas.filter(t => t.esquema === e.esquema);
  md += `- **${e.esquema}** — ${e.descr}: ${ts.map(t => `[${t.tabla}](#${e.esquema}${t.tabla})`).join(', ')}\n`;
}
md += `\nTotal: ${tablas.filter(t => t.tipo === 'r').length} tablas y ${tablas.filter(t => t.tipo === 'v').length} vistas.\n`;

for (const e of esquemas) {
  md += `\n---\n\n## Esquema \`${e.esquema}\`\n${e.descr}\n`;
  for (const t of tablas.filter(t => t.esquema === e.esquema)) {
    md += `\n### <a id="${e.esquema}${t.tabla}"></a>${t.tipo === 'v' ? 'Vista' : 'Tabla'} \`${e.esquema}.${t.tabla}\`\n${esc(t.descr)}\n\n`;
    md += `| Columna | Tipo | Nulo | Por defecto | Clave | Descripción |\n|---|---|---|---|---|---|\n`;
    for (const c of columnas.filter(c => c.oid === t.oid)) {
      const k = `${t.oid}:${c.attnum}`;
      const m = [...(marcas[k] ?? [])].join(', ');
      const fk = fkMap[k] ? ` → \`${fkMap[k]}\`` : '';
      const def = c.ident ? 'identity' : (c.defecto ?? '');
      md += `| \`${c.col}\` | ${esc(c.tipo)} | ${c.nn ? 'No' : 'Sí'} | ${esc(def)} | ${m}${fk} | ${esc(c.descr)} |\n`;
    }
    const checks = restr.filter(r => r.oid === t.oid && r.tipo === 'c');
    const uqs = restr.filter(r => r.oid === t.oid && r.tipo === 'u' && r.conkey.length > 1);
    const uix = uniqIdx.filter(u => u.oid === t.oid);
    const trs = trig.filter(x => x.oid === t.oid);
    if (checks.length || uqs.length || uix.length) {
      md += `\n**Reglas:**\n`;
      for (const r of checks) md += `- \`${esc(r.def)}\`\n`;
      for (const r of uqs) md += `- Único combinado: \`${esc(r.def)}\`\n`;
      for (const u of uix) md += `- Índice único: \`${esc(u.def.replace(/^CREATE UNIQUE INDEX \S+ ON /, ''))}\`\n`;
    }
    if (trs.length) md += `\n**Triggers:** ${trs.map(x => `\`${x.nombre}\` (${x.funcion})`).join(', ')}\n`;
  }
}
writeFileSync(`${salida}/03_diccionario_datos.md`, md);

// ---------- DBML para dbdiagram.io ----------
let dbml = `// Pegar en https://dbdiagram.io para ver el diagrama (solo tablas y relaciones)\n// Generado desde 01_esquema.sql\n\n`;
for (const t of tablas.filter(t => t.tipo === 'r')) {
  dbml += `Table "${t.esquema}"."${t.tabla}" {\n`;
  for (const c of columnas.filter(c => c.oid === t.oid)) {
    const k = `${t.oid}:${c.attnum}`;
    const s = [];
    if (marcas[k]?.has('PK')) s.push('pk');
    if (marcas[k]?.has('UQ')) s.push('unique');
    if (c.nn && !marcas[k]?.has('PK')) s.push('not null');
    if (c.descr) s.push(`note: '${c.descr.replace(/'/g, "\\'")}'`);
    dbml += `  "${c.col}" "${c.tipo}"${s.length ? ` [${s.join(', ')}]` : ''}\n`;
  }
  if (t.descr) dbml += `  Note: '${t.descr.replace(/'/g, "\\'")}'\n`;
  dbml += `}\n\n`;
}
for (const r of restr.filter(r => r.tipo === 'f')) {
  const t = tablas.find(t => t.oid === r.oid);
  if (!t) continue;
  const col = (await db.query(`select attname from pg_attribute where attrelid=$1 and attnum=$2`, [r.oid, r.conkey[0]])).rows[0].attname;
  const [rs, rt] = r.ref.split('.');
  const rc = await refCol(r.ref, r.confkey[0]);
  dbml += `Ref: "${t.esquema}"."${t.tabla}"."${col}" > "${rs}"."${rt}"."${rc}"\n`;
}
for (const e of esquemas.filter(e => e.esquema !== 'rep')) {
  const ts = tablas.filter(t => t.esquema === e.esquema && t.tipo === 'r');
  if (ts.length) dbml += `\nTableGroup ${e.esquema} {\n${ts.map(t => `  "${t.esquema}"."${t.tabla}"`).join('\n')}\n}\n`;
}
writeFileSync(`${salida}/04_diagrama.dbml`, dbml);
console.log('tablas', tablas.filter(t => t.tipo === 'r').length, 'vistas', tablas.filter(t => t.tipo === 'v').length, 'fks', restr.filter(r => r.tipo === 'f').length);
