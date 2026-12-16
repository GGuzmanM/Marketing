import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useSesion } from '../services/sesion';
import { Campo } from '../components/Campo';
import { Icono } from '../components/Icono';
import { useAvisos } from '../components/Avisos';

export function CambiarContrasena() {
  const { usuario, recargar, salir } = useSesion();
  const navegar = useNavigate();
  const avisar = useAvisos();
  const [datos, setDatos] = useState({ actual: '', nueva: '', repetir: '' });
  const [ver, setVer] = useState({ actual: false, nueva: false, repetir: false });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const obligatorio = usuario?.debe_cambiar_contrasena;

  const reglas = [
    { ok: datos.nueva.length >= 10, texto: 'Al menos 10 caracteres' },
    { ok: /[a-zA-Z]/.test(datos.nueva) && /\d/.test(datos.nueva), texto: 'Contiene letras y números' },
    { ok: !usuario?.usuario || !datos.nueva.toLowerCase().includes(usuario.usuario.toLowerCase()), texto: 'No contiene su nombre de usuario' },
    { ok: !datos.actual || datos.nueva !== datos.actual, texto: 'Distinta a la contraseña actual' },
    { ok: !!datos.repetir && datos.nueva === datos.repetir, texto: 'Las dos contraseñas coinciden' },
  ];
  const todoValido = !!datos.actual && reglas.every(r => r.ok);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!todoValido) {
      return setError('Complete todos los requisitos de la nueva contraseña.');
    }
    setError('');
    setEnviando(true);
    try {
      await api.post('/auth/cambiar-contrasena', { actual: datos.actual, nueva: datos.nueva });
      await recargar();
      avisar('Contraseña actualizada.');
      navegar('/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const volver = () => {
    if (window.history.length > 1) navegar(-1);
    else navegar('/');
  };

  const ojo = (campo: keyof typeof ver) => (
    <button type="button" className="boton-icono" onClick={() => setVer(v => ({ ...v, [campo]: !v[campo] }))}
      title={ver[campo] ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      aria-label={ver[campo] ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver[campo]}>
      <Icono nombre="ojo" />
    </button>
  );

  return (
    <div className="centrado">
      <form className="tarjeta tarjeta-angosta" onSubmit={enviar}>
        <h1>Cambiar contraseña</h1>
        {obligatorio && (
          <p className="aviso">Está usando una contraseña temporal. Elija una propia para continuar.</p>
        )}
        {error && <p className="aviso aviso-error" role="alert">{error}</p>}
        <Campo etiqueta={obligatorio ? 'Contraseña temporal' : 'Contraseña actual'}>
          <div className="entrada-con-boton">
            <input type={ver.actual ? 'text' : 'password'} autoComplete="current-password" value={datos.actual}
              onChange={e => setDatos({ ...datos, actual: e.target.value })} />
            {ojo('actual')}
          </div>
        </Campo>
        <Campo etiqueta="Contraseña nueva">
          <div className="entrada-con-boton">
            <input type={ver.nueva ? 'text' : 'password'} autoComplete="new-password" value={datos.nueva}
              onChange={e => setDatos({ ...datos, nueva: e.target.value })} />
            {ojo('nueva')}
          </div>
        </Campo>
        <Campo etiqueta="Repita la contraseña nueva">
          <div className="entrada-con-boton">
            <input type={ver.repetir ? 'text' : 'password'} autoComplete="new-password" value={datos.repetir}
              onChange={e => setDatos({ ...datos, repetir: e.target.value })} />
            {ojo('repetir')}
          </div>
        </Campo>
        <ul className="lista-reglas" aria-label="Requisitos de contraseña">
          {reglas.map(r => (
            <li key={r.texto} className={datos.nueva ? (r.ok ? 'regla-ok' : 'regla-falta') : ''}>
              <Icono nombre={datos.nueva && r.ok ? 'check' : 'reloj'} tamano={14} />
              <span>{r.texto}</span>
            </li>
          ))}
        </ul>
        <button className="boton boton-ancho" disabled={enviando || !todoValido}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
        <p className="pie-tarjeta">
          {obligatorio
            ? <button type="button" className="boton-texto" onClick={() => salir()}>Salir</button>
            : <button type="button" className="boton-texto" onClick={volver}>Volver</button>}
        </p>
      </form>
    </div>
  );
}
