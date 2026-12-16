import { env } from '../config/env.js';

export type NivelLog = 'debug' | 'info' | 'warn' | 'error';

const PESO: Record<NivelLog, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function nivelActivo(): number {
  const configurado = (process.env.LOG_LEVEL ?? '').toLowerCase() as NivelLog;
  if (configurado in PESO) return PESO[configurado];
  // Durante las pruebas automáticas solo se muestran errores reales para mantener la salida limpia
  if (process.env.VITEST) return PESO.error;
  return env.esProduccion ? PESO.info : PESO.debug;
}

function serializarError(e: unknown) {
  if (!(e instanceof Error)) return e;
  const extra = e as NodeJS.ErrnoException & { status?: number; codigo?: string };
  return {
    nombre: e.name,
    mensaje: e.message,
    codigo: extra.codigo ?? extra.code,
    stack: env.esProduccion ? undefined : e.stack?.split('\n').slice(0, 5).join('\n'),
  };
}

function emitir(nivel: NivelLog, mensaje: string, datos?: Record<string, unknown>) {
  if (PESO[nivel] < nivelActivo()) return;
  const ahora = new Date().toISOString();
  const limpio: Record<string, unknown> = {};
  if (datos) {
    for (const [k, v] of Object.entries(datos)) {
      if (v === undefined) continue;
      limpio[k] = v instanceof Error ? serializarError(v) : v;
    }
  }

  if (env.esProduccion) {
    const linea = JSON.stringify({ ts: ahora, nivel, mensaje, ...limpio });
    if (nivel === 'error') console.error(linea);
    else if (nivel === 'warn') console.warn(linea);
    else console.log(linea);
    return;
  }

  const hora = ahora.slice(11, 23);
  const extras = Object.keys(limpio).length ? ` ${JSON.stringify(limpio)}` : '';
  const linea = `[${hora}] ${nivel.toUpperCase().padEnd(5)} ${mensaje}${extras}`;
  if (nivel === 'error') console.error(linea);
  else if (nivel === 'warn') console.warn(linea);
  else console.log(linea);
}

export const logger = {
  debug: (mensaje: string, datos?: Record<string, unknown>) => emitir('debug', mensaje, datos),
  info: (mensaje: string, datos?: Record<string, unknown>) => emitir('info', mensaje, datos),
  warn: (mensaje: string, datos?: Record<string, unknown>) => emitir('warn', mensaje, datos),
  error: (mensaje: string, datos?: Record<string, unknown>) => emitir('error', mensaje, datos),
};
