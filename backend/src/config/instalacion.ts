import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { BaseDatos } from './db.js';
import { env } from './env.js';

const LOCK_MIGRACION = 918273645;

/**
 * Instala la base si está vacía (01_esquema + 02_datos_iniciales) y aplica
 * las migraciones de database/migraciones que falten, en orden de nombre.
 */
export async function instalarBaseDatos(db: BaseDatos, log: (m: string) => void = () => {}) {
  const leer = (archivo: string) => readFileSync(path.join(env.dirBaseDatos, archivo), 'utf8');

  const ejecutar = async () => {
    const { rows } = await db.query<{ existe: string | null }>(`select to_regclass('cfg.parametro')::text as existe`);
    if (!rows[0].existe) {
      log('Base vacía: creando estructura y datos iniciales...');
      await db.transaccion(async c => {
        for (const archivo of ['01_esquema.sql', '02_datos_iniciales.sql']) {
          await c.exec(leer(archivo));
        }
      });
      log('Estructura creada.');
    }

    await db.exec(`create table if not exists public.migracion_aplicada (
      archivo text primary key, aplicada_en timestamptz not null default now())`);
    const dirMig = path.join(env.dirBaseDatos, 'migraciones');
    const archivos = existsSync(dirMig) ? readdirSync(dirMig).filter(f => f.endsWith('.sql')).sort() : [];
    const aplicadas = new Set((await db.query<{ archivo: string }>('select archivo from public.migracion_aplicada')).rows.map(r => r.archivo));
    for (const archivo of archivos.filter(a => !aplicadas.has(a))) {
      log(`Aplicando migración ${archivo}...`);
      await db.transaccion(async c => {
        await c.exec(readFileSync(path.join(dirMig, archivo), 'utf8'));
        await c.query('insert into public.migracion_aplicada (archivo) values ($1)', [archivo]);
      });
    }
  };

  if (db.tipo === 'postgres') {
    await db.query('select pg_advisory_lock($1)', [LOCK_MIGRACION]);
    try {
      await ejecutar();
    } finally {
      await db.query('select pg_advisory_unlock($1)', [LOCK_MIGRACION]).catch(() => {});
    }
  } else {
    await ejecutar();
  }
}
