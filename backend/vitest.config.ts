import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Los archivos de las pruebas van a una carpeta temporal, nunca a la NAS
    env: { DB_LOCAL_DIR: 'memory://', DATABASE_URL: '', NODE_ENV: 'test', ARCHIVOS_DIR: path.join(os.tmpdir(), 'mkt-pruebas-archivos') },
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
