import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icono } from './Icono';

type Tipo = 'ok' | 'error' | 'alerta' | 'info';
interface Aviso { id: number; texto: string; tipo: Tipo; duracion: number }

const Contexto = createContext<(texto: string, tipo?: Tipo) => void>(() => {});

/** Mensajes breves que confirman una acción, pausan al pasar el cursor y se pueden cerrar a mano. */
export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);
  const relojes = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const quitar = useCallback((id: number) => {
    const t = relojes.current.get(id);
    if (t) { clearTimeout(t); relojes.current.delete(id); }
    setAvisos(a => a.filter(x => x.id !== id));
  }, []);

  const programar = useCallback((id: number, ms: number) => {
    const previo = relojes.current.get(id);
    if (previo) clearTimeout(previo);
    relojes.current.set(id, setTimeout(() => quitar(id), ms));
  }, [quitar]);

  const pausar = useCallback((id: number) => {
    const t = relojes.current.get(id);
    if (t) { clearTimeout(t); relojes.current.delete(id); }
  }, []);

  const avisar = useCallback((texto: string, tipo: Tipo = 'ok') => {
    const id = siguiente.current++;
    const duracion = tipo === 'error' ? 7500 : tipo === 'alerta' ? 5500 : 4000;
    setAvisos(a => {
      const descartados = a.slice(0, Math.max(0, a.length - 2));
      descartados.forEach(d => {
        const t = relojes.current.get(d.id);
        if (t) { clearTimeout(t); relojes.current.delete(d.id); }
      });
      return [...a.slice(-2), { id, texto, tipo, duracion }];
    });
    programar(id, duracion);
  }, [programar]);

  useEffect(() => () => {
    relojes.current.forEach(t => clearTimeout(t));
    relojes.current.clear();
  }, []);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div className="avisos-flotantes" aria-live="polite">
        {avisos.map(a => (
          <div key={a.id} role={a.tipo === 'error' ? 'alert' : 'status'}
            className={`aviso-flotante aviso-flotante-${a.tipo} entrar`}
            onMouseEnter={() => pausar(a.id)}
            onMouseLeave={() => programar(a.id, 2500)}>
            <Icono nombre={a.tipo === 'error' || a.tipo === 'alerta' ? 'alerta' : 'check'} />
            <span className="aviso-flotante-texto">{a.texto}</span>
            <button type="button" className="aviso-cerrar" onClick={() => quitar(a.id)} aria-label="Cerrar aviso">
              <Icono nombre="x" tamano={14} />
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAvisos = () => useContext(Contexto);
