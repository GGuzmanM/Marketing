import { Navigate, Route, Routes } from 'react-router-dom';
import { RutaProtegida } from './components/RutaProtegida';
import { Layout } from './components/Layout';
import { Ingresar } from './pages/Ingresar';
import { CambiarContrasena } from './pages/CambiarContrasena';
import { Inicio } from './pages/Inicio';
import { SolicitudNueva } from './pages/SolicitudNueva';
import { SolicitudConsulta } from './pages/SolicitudConsulta';
import { Solicitudes } from './pages/Solicitudes';
import { SolicitudDetalle } from './pages/SolicitudDetalle';
import { SolicitudRegistrar } from './pages/SolicitudRegistrar';
import { Usuarios } from './pages/Usuarios';
import { UsuarioDetalle } from './pages/UsuarioDetalle';
import { Delegaciones } from './pages/Delegaciones';
import { CatalogosAdmin } from './pages/CatalogosAdmin';
import { Auditoria } from './pages/Auditoria';
import { Trabajos } from './pages/Trabajos';
import { TrabajoNuevo } from './pages/TrabajoNuevo';
import { TrabajoDetalle } from './pages/TrabajoDetalle';
import { Aprobaciones } from './pages/Aprobaciones';
import { Flujos } from './pages/Flujos';
import { Almacenamiento } from './pages/Almacenamiento';
import { Actividades } from './pages/Actividades';

export function App() {
  return (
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
  );
}
