import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ProveedorSesion } from './services/sesion';
import { ProveedorAvisos } from './components/Avisos';
import { ProveedorDialogo } from './components/Dialogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { App } from './App';
import './services/tema';
import './styles/global.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <ProveedorSesion>
          <ProveedorAvisos>
            <ProveedorDialogo>
              <App />
            </ProveedorDialogo>
          </ProveedorAvisos>
        </ProveedorSesion>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
