import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useSesion } from '../services/sesion';
import { Campo } from '../components/Campo';

export function CambiarContrasena() {
  const { usuario, recargar, salir } = useSesion();
  const navegar = useNavigate();
  const [datos, setDatos] = useState({ actual: '', nueva: '', repetir: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const obligatorio = usuario?.debe_cambiar_contrasena;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (datos.nueva !== datos.repetir) return setError('La contraseña nueva no coincide en los dos campos.');
    setError('');
    setEnviando(true);
    try {
      await api.post('/auth/cambiar-contrasena', { actual: datos.actual, nueva: datos.nueva });
      await recargar();
      navegar('/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="centrado">
      <form className="tarjeta tarjeta-angosta" onSubmit={enviar}>
        <h1>Cambiar contraseña</h1>
        {obligatorio && (
          <p className="aviso">Está usando una contraseña temporal. Elija una propia para continuar.</p>
        )}
        {error && <p className="aviso aviso-error">{error}</p>}
        <Campo etiqueta={obligatorio ? 'Contraseña temporal' : 'Contraseña actual'}>
          <input type="password" autoComplete="current-password" value={datos.actual}
            onChange={e => setDatos({ ...datos, actual: e.target.value })} />
        </Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Al menos 10 caracteres, con letras y números.">
          <input type="password" autoComplete="new-password" value={datos.nueva}
            onChange={e => setDatos({ ...datos, nueva: e.target.value })} />
        </Campo>
        <Campo etiqueta="Repita la contraseña nueva">
          <input type="password" autoComplete="new-password" value={datos.repetir}
            onChange={e => setDatos({ ...datos, repetir: e.target.value })} />
        </Campo>
        <button className="boton boton-ancho" disabled={enviando || !datos.actual || !datos.nueva}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
        <p className="pie-tarjeta">
          {obligatorio
            ? <button type="button" className="boton-texto" onClick={() => salir()}>Salir</button>
            : <button type="button" className="boton-texto" onClick={() => navegar(-1)}>Volver</button>}
        </p>
      </form>
    </div>
  );
}
