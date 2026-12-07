// Service worker mínimo: permite instalar la aplicación.
// No guarda datos del sistema en el equipo; /api siempre va al servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
