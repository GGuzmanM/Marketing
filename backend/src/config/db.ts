import { mkdirSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

/** Lo mínimo que necesitan los modelos para leer y escribir. */
export interface Consulta {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Varias sentencias sin parámetros (instalación y migraciones). */
  exec(sql: string): Promise<void>;
}

export interface BaseDatos extends Consulta {
  readonly tipo: 'postgres' | 'local';
  transaccion<T>(fn: (c: Consulta) => Promise<T>): Promise<T>;
  /** Ejecuta una operación bajo un bloqueo consultivo de sesión en una conexión fija. */
  conBloqueo<T>(llave: number, fn: () => Promise<T>): Promise<T>;
  cerrar(): Promise<void>;
}

// Tipos de PostgreSQL que se devuelven como número o texto simple
const INT8 = 20, NUMERIC = 1700, DATE = 1082;

async function conectarPostgres(url: string): Promise<BaseDatos> {
  pg.types.setTypeParser(INT8, v => Number(v));
  pg.types.setTypeParser(NUMERIC, v => Number(v));
  pg.types.setTypeParser(DATE, v => v);
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    options: '-c timezone=America/Lima -c statement_timeout=30000',
  });
  // Evita que un corte de red en una conexión inactiva derribe el proceso de Node
  pool.on('error', err => logger.error('Error en conexión inactiva del pool de PostgreSQL', { err }));
  await pool.query('select 1');
  return {
    tipo: 'postgres',
    query: (sql, params) => pool.query(sql, params as any[]) as any,
    exec: async sql => { await pool.query(sql); },
    async transaccion(fn) {
      const cliente = await pool.connect();
      let errorRollback: unknown = null;
      try {
        await cliente.query('begin');
        const r = await fn({
          query: (sql, params) => cliente.query(sql, params as any[]) as any,
          exec: async sql => { await cliente.query(sql); },
        });
        await cliente.query('commit');
        return r;
      } catch (e) {
        try {
          await cliente.query('rollback');
        } catch (rbErr) {
          errorRollback = rbErr;
          logger.error('Error al hacer rollback en PostgreSQL', { err: rbErr });
        }
        throw e;
      } finally {
        cliente.release(errorRollback ? true : undefined);
      }
    },
    async conBloqueo(llave, fn) {
      const cliente = await pool.connect();
      let errorUnlock: unknown = null;
      try {
        await cliente.query('select pg_advisory_lock($1)', [llave]);
        return await fn();
      } finally {
        try {
          await cliente.query('select pg_advisory_unlock($1)', [llave]);
        } catch (err) {
          errorUnlock = err;
          logger.error('Error al liberar pg_advisory_unlock', { llave, err });
        } finally {
          cliente.release(errorUnlock ? true : undefined);
        }
      }
    },
    cerrar: () => pool.end(),
  };
}

async function conectarLocal(dir: string): Promise<BaseDatos> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  if (!dir.includes('://')) mkdirSync(path.dirname(dir), { recursive: true });
  const db = new PGlite(dir, {
    parsers: {
      [types.INT8]: (v: string) => Number(v),
      [types.NUMERIC]: (v: string) => Number(v),
      [types.DATE]: (v: string) => v,
    },
  });
  await db.waitReady;
  await db.exec(`set time zone 'America/Lima'`);
  return {
    tipo: 'local',
    query: (sql, params) => db.query(sql, params as any[]) as any,
    exec: async sql => { await db.exec(sql); },
    transaccion: fn => db.transaction(tx => fn({
      query: (sql, params) => tx.query(sql, params as any[]) as any,
      exec: async sql => { await tx.exec(sql); },
    })),
    conBloqueo: (_llave, fn) => fn(),
    cerrar: () => db.close(),
  };
}

let instancia: BaseDatos | null = null;

export async function iniciarBD(): Promise<BaseDatos> {
  if (!instancia) {
    instancia = env.databaseUrl ? await conectarPostgres(env.databaseUrl) : await conectarLocal(env.dbLocalDir);
  }
  return instancia;
}

export function bd(): BaseDatos {
  if (!instancia) throw new Error('La base de datos no está iniciada (llamar a iniciarBD).');
  return instancia;
}

export async function cerrarBD() {
  if (instancia) await instancia.cerrar();
  instancia = null;
}

/** Quién hace la acción: lo leen los triggers de auditoría (app.usuario_id, app.ip, app.motivo). */
export interface Contexto {
  usuarioId?: number | null;
  ip?: string | null;
  motivo?: string | null;
}

/** Ejecuta en una transacción, informando a la base quién hace el cambio. */
export function conContexto<T>(ctx: Contexto, fn: (c: Consulta) => Promise<T>): Promise<T> {
  return bd().transaccion(async c => {
    await c.query(
      `select set_config('app.usuario_id', $1, true), set_config('app.ip', $2, true), set_config('app.motivo', $3, true)`,
      [ctx.usuarioId ? String(ctx.usuarioId) : '', ctx.ip ?? '', ctx.motivo ?? ''],
    );
    return fn(c);
  });
}
