import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSesion } from '../services/sesion';
import { Campo } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Personaje } from '../components/Personaje';

export function Ingresar() {
  const { usuario, sesionExpirada, ingresar } = useSesion();
  const navegar = useNavigate();
  const desde = (useLocation().state as { desde?: string } | null)?.desde ?? '/';
  const [datos, setDatos] = useState({ usuario: '', contrasena: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [ver, setVer] = useState(false);

  if (usuario) return <Navigate to={desde} replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const u = await ingresar(datos.usuario, datos.contrasena);
      navegar(u.debe_cambiar_contrasena ? '/cambiar-contrasena' : desde, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="ingreso-pantalla">
      <section className="ingreso-marca" aria-label="Presentación del sistema">
        <div className="ingreso-logo">
          <img src="/icon-192.png" alt="" width={42} height={42} />
          <div>
            <strong>Sistema de Marketing</strong>
            <span>Limablue</span>
          </div>
        </div>

        <div className="ingreso-hero">
          <h1>De la idea a la pieza publicada, en un solo lugar.</h1>
          <p>Centralice pedidos de las áreas, controle versiones por etapa y gestione aprobaciones sin perder trazabilidad.</p>
          <ul className="ingreso-puntos">
            <li>
              <span className="ingreso-punto-icono"><Icono nombre="solicitudes" tamano={16} /></span>
              <span>Recepción ordenada de solicitudes y plazos claros</span>
            </li>
            <li>
              <span className="ingreso-punto-icono"><Icono nombre="aprobar" tamano={16} /></span>
              <span>Flujos por etapa con revisión y aprobación en un clic</span>
            </li>
            <li>
              <span className="ingreso-punto-icono"><Icono nombre="disco" tamano={16} /></span>
              <span>Entregables, guiones y archivos respaldados en red interna</span>
            </li>
          </ul>
        </div>

        <div className="ingreso-marca-pie">
          <span>Uso interno · Área de Marketing y TI</span>
          <Personaje quien="pietro" alto={148} className="ingreso-personaje-marca" />
        </div>
      </section>

      <main className="ingreso-panel">
        <div className="ingreso-caja entrar">
          <div className="ingreso-movil-marca">
            <img src="/icon-192.png" alt="" width={38} height={38} />
            <div>
              <strong style={{ display: 'block', lineHeight: 1.15 }}>Sistema de Marketing</strong>
              <span className="marca-etiqueta">Limablue</span>
            </div>
          </div>

          <form className="tarjeta ingreso-tarjeta" onSubmit={enviar}>
            <div>
              <h2>Iniciar sesión</h2>
              <p className="ingreso-tarjeta-sub">Ingrese con su usuario corporativo para continuar.</p>
            </div>
            {sesionExpirada && !error && (
              <p className="aviso aviso-alerta" role="status">Su sesión venció o fue cerrada. Ingrese nuevamente para continuar.</p>
            )}
            {error && <p className="aviso aviso-error" role="alert">{error}</p>}
            <Campo etiqueta="Usuario">
              <div className="entrada-icono">
                <Icono nombre="usuario" tamano={16} />
                <input autoFocus autoComplete="username" placeholder="ej. cguzman" value={datos.usuario}
                  onChange={e => setDatos({ ...datos, usuario: e.target.value })} />
              </div>
            </Campo>
            <Campo etiqueta="Contraseña">
              <div className="entrada-icono entrada-con-boton">
                <Icono nombre="candado" tamano={16} />
                <input type={ver ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={datos.contrasena}
                  onChange={e => setDatos({ ...datos, contrasena: e.target.value })} />
                <button type="button" className="boton-icono" onClick={() => setVer(!ver)}
                  title={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
                  <Icono nombre="ojo" />
                </button>
              </div>
            </Campo>
            <button className="boton boton-ancho" disabled={enviando || !datos.usuario || !datos.contrasena}>
              {enviando ? 'Ingresando…' : 'Ingresar al sistema'}
            </button>
          </form>

          <Link to="/solicitar" className="ingreso-publico">
            <span>
              <strong>¿Necesita una pieza o apoyo de Marketing?</strong>
              <span>Envíe una solicitud sin necesidad de iniciar sesión</span>
            </span>
            <Icono nombre="flecha" tamano={18} />
          </Link>
        </div>
      </main>
    </div>
  );
}
