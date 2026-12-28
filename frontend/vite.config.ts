import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // true = escucha también por la IP de esta PC, para abrirlo desde otro equipo de la red
    host: true,
    port: 5173,
    // En desarrollo, las llamadas a /api van al backend.
    // changeOrigin en false: el backend recibe la misma dirección con la que se abrió la página
    // (localhost o la IP). Si no, al entrar por la IP rechaza el ingreso por "origen no permitido".
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } },
  },
});
