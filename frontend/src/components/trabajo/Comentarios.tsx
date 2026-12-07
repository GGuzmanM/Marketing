import { useState, type FormEvent } from 'react';
import { api, type TrabajoDetalle } from '../../services/api';
import { verFechaHora } from '../../services/formato';
import { Avatar } from '../Campo';
import { useAvisos } from '../Avisos';

/** Conversación del trabajo. Con @usuario se menciona a alguien del equipo. */
export function Comentarios({ t, alCambiar }: { t: TrabajoDetalle; alCambiar: () => void }) {
  const [cuerpo, setCuerpo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const avisar = useAvisos();

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!cuerpo.trim()) return;
    setEnviando(true);
    try {
      await api.post(`/trabajos/${t.codigo}/comentarios`, { cuerpo });
      setCuerpo('');
      alCambiar();
    } catch (err) {
      avisar((err as Error).message, 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="tarjeta">
      <h2>Comentarios{!!t.comentarios.length && <span className="tenue"> · {t.comentarios.length}</span>}</h2>
      {t.comentarios.length === 0 && <p className="tenue">Aún no hay comentarios. Úselos para coordinar sin salir del trabajo.</p>}
      <ul className="comentarios">
        {t.comentarios.map(c => (
          <li key={c.id}>
            <Avatar nombre={c.autor} chico />
            <div>
              <div><strong>{c.autor}</strong> <span className="tenue" style={{ fontSize: '.8rem' }}>{verFechaHora(c.creado_en)}</span></div>
              <p className="texto-largo" style={{ margin: 0 }}>
                {c.cuerpo.split(/(@[a-z0-9._-]{3,40})/gi).map((parte, i) => (parte.startsWith('@') ? <span key={i} className="mencion">{parte}</span> : parte))}
              </p>
              {!!c.menciones.length && <span className="tenue" style={{ fontSize: '.8rem' }}>Mencionó a {c.menciones.join(', ')}</span>}
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={enviar} className="pila" style={{ gap: '.5rem' }}>
        <textarea rows={2} value={cuerpo} onChange={e => setCuerpo(e.target.value)} maxLength={2000}
          placeholder="Escriba un comentario. Use @usuario para mencionar a alguien." aria-label="Comentario" />
        <div className="acciones">
          <button className="boton boton-chico" disabled={enviando || !cuerpo.trim()}>{enviando ? 'Enviando…' : 'Comentar'}</button>
        </div>
      </form>
    </section>
  );
}
