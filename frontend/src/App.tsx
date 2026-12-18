import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RutaProtegida } from './components/RutaProtegida';
import { Layout } from './components/Layout';
import { Esqueleto } from './components/Campo';

// Carga diferida por pantalla: las vistas públicas (/solicitar, /consultar) no descargan todo el sistema interno
const Ingresar = lazy(() => import('./pages/Ingresar').then(m => ({ default: m.Ingresar })));
const CambiarContrasena = lazy(() => import('./pages/CambiarContrasena').then(m => ({ default: m.CambiarContrasena })));
const Inicio = lazy(() => import('./pages/Inicio').then(m => ({ default: m.Inicio })));
const SolicitudNueva = lazy(() => import('./pages/SolicitudNueva').then(m => ({ default: m.SolicitudNueva })));
const SolicitudConsulta = lazy(() => import('./pages/SolicitudConsulta').then(m => ({ default: m.SolicitudConsulta })));
const Solicitudes = lazy(() => import('./pages/Solicitudes').then(m => ({ default: m.Solicitudes })));
const SolicitudDetalle = lazy(() => import('./pages/SolicitudDetalle').then(m => ({ default: m.SolicitudDetalle })));
const SolicitudRegistrar = lazy(() => import('./pages/SolicitudRegistrar').then(m => ({ default: m.SolicitudRegistrar })));
const Usuarios = lazy(() => import('./pages/Usuarios').then(m => ({ default: m.Usuarios })));
const UsuarioDetalle = lazy(() => import('./pages/UsuarioDetalle').then(m => ({ default: m.UsuarioDetalle })));
const Delegaciones = lazy(() => import('./pages/Delegaciones').then(m => ({ default: m.Delegaciones })));
const CatalogosAdmin = lazy(() => import('./pages/CatalogosAdmin').then(m => ({ default: m.CatalogosAdmin })));
const Auditoria = lazy(() => import('./pages/Auditoria').then(m => ({ default: m.Auditoria })));
const Trabajos = lazy(() => import('./pages/Trabajos').then(m => ({ default: m.Trabajos })));
const TrabajoNuevo = lazy(() => import('./pages/TrabajoNuevo').then(m => ({ default: m.TrabajoNuevo })));
const TrabajoDetalle = lazy(() => import('./pages/TrabajoDetalle').then(m => ({ default: m.TrabajoDetalle })));
const Aprobaciones = lazy(() => import('./pages/Aprobaciones').then(m => ({ default: m.Aprobaciones })));
const Flujos = lazy(() => import('./pages/Flujos').then(m => ({ default: m.Flujos })));
const Almacenamiento = lazy(() => import('./pages/Almacenamiento').then(m => ({ default: m.Almacenamiento })));
const Actividades = lazy(() => import('./pages/Actividades').then(m => ({ default: m.Actividades })));
const Resumen = lazy(() => import('./pages/Resumen').then(m => ({ default: m.Resumen })));

function PantallaCargando() {
  return (
    <div className="pagina" style={{ padding: '1rem 0' }}>
      <div className="tarjeta"><Esqueleto lineas={6} /></div>
    </div>
  );
}

export function App() {
  return (
    <Suspense fallback={<PantallaCargando />}>
      <Routes>
        {/* Sin iniciar sesión: formulario para las áreas */}
        <Route path="/solicitar" element={<SolicitudNueva />} />
        <Route path="/consultar" element={<SolicitudConsulta />} />
        <Route path="/ingresar" element={<Ingresar />} />

        {/* Con sesión */}
        <Route element={<RutaProtegida />}>
          <Route path="/cambiar-contrasena" element={<CambiarContrasena />} />
          <Route element={<Layout />}>
            <Route index element={<Inicio />} />
            <Route element={<RutaProtegida permisos={['ticket.ver']} />}>
              <Route path="/solicitudes" element={<Solicitudes />} />
              <Route path="/solicitudes/:codigo" element={<SolicitudDetalle />} />
            </Route>
            <Route element={<RutaProtegida permisos={['ticket.registrar']} />}>
              <Route path="/solicitudes/registrar" element={<SolicitudRegistrar />} />
            </Route>
            <Route element={<RutaProtegida permisos={['trabajo.crear']} />}>
              <Route path="/trabajos/nuevo" element={<TrabajoNuevo />} />
            </Route>
            <Route element={<RutaProtegida permisos={['trabajo.ver']} />}>
              <Route path="/trabajos" element={<Trabajos />} />
              <Route path="/trabajos/:codigo" element={<TrabajoDetalle />} />
              <Route path="/aprobaciones" element={<Aprobaciones />} />
              <Route path="/actividades" element={<Actividades />} />
              <Route path="/flujos" element={<Flujos />} />
            </Route>
            <Route element={<RutaProtegida permisos={['trabajo.ver', 'reporte.ver']} />}>
              <Route path="/resumen" element={<Resumen />} />
            </Route>
            <Route element={<RutaProtegida permisos={['usuario.gestionar']} />}>
              <Route path="/usuarios" element={<Usuarios />} />
              <Route path="/usuarios/:id" element={<UsuarioDetalle />} />
              <Route path="/almacenamiento" element={<Almacenamiento />} />
            </Route>
            <Route element={<RutaProtegida permisos={['usuario.gestionar', 'ticket.aprobar']} />}>
              <Route path="/delegaciones" element={<Delegaciones />} />
            </Route>
            <Route element={<RutaProtegida permisos={['catalogo.gestionar', 'trabajo.crear']} />}>
              <Route path="/catalogos" element={<CatalogosAdmin />} />
            </Route>
            <Route element={<RutaProtegida permisos={['auditoria.ver']} />}>
              <Route path="/auditoria" element={<Auditoria />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
