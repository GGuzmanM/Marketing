import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSesion } from '../services/sesion';
import { Campo } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Personaje } from '../components/Personaje';

export function Ingresar() {
  const { usuario, ingresar } = useSesion();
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
    <div className="centrado">
      <div className="ingreso">
      <Personaje quien="pietro" alto={132} className="ingreso-personaje" />
      <form className="tarjeta tarjeta-angosta" onSubmit={enviar}>
        <div className="encabezado-tarjeta">
          <img src="/icon-192.png" alt="" width={40} height={40} />
          <div>
            <h1>Sistema de Marketing</h1>
            <p className="tenue">Limablue</p>
          </div>
        </div>
        {error && <p className="aviso aviso-error">{error}</p>}
        <Campo etiqueta="Usuario">
          <input autoFocus autoComplete="username" value={datos.usuario}
            onChange={e => setDatos({ ...datos, usuario: e.target.value })} />
        </Campo>
        <Campo etiqueta="Contraseña">
          <div className="entrada-con-boton">
            <input type={ver ? 'text' : 'password'} autoComplete="current-password" value={datos.contrasena}
              onChange={e => setDatos({ ...datos, contrasena: e.target.value })} />
            <button type="button" className="boton-icono" onClick={() => setVer(!ver)}
              title={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
              <Icono nombre="ojo" />
            </button>
          </div>
        </Campo>
        <button className="boton boton-ancho" disabled={enviando || !datos.usuario || !datos.contrasena}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
        <p className="pie-tarjeta">
          ¿Necesita algo de Marketing? <Link to="/solicitar">Enviar una solicitud</Link>
        </p>
      </form>
      </div>
    </div>
  );
}
