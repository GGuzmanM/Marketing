import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Icono } from './Icono';

type Tipo = 'ok' | 'error';
interface Aviso { id: number; texto: string; tipo: Tipo }

const Contexto = createContext<(texto: string, tipo?: Tipo) => void>(() => {});

/** Mensajes breves que confirman una acción y desaparecen solos. */
export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);

  const avisar = useCallback((texto: string, tipo: Tipo = 'ok') => {
    const id = siguiente.current++;
    setAvisos(a => [...a.slice(-2), { id, texto, tipo }]);
    setTimeout(() => setAvisos(a => a.filter(x => x.id !== id)), tipo === 'error' ? 7000 : 4000);
  }, []);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div className="avisos-flotantes" role="status" aria-live="polite">
        {avisos.map(a => (
          <div key={a.id} className={`aviso-flotante entrar ${a.tipo === 'error' ? 'aviso-flotante-error' : ''}`}>
            <Icono nombre={a.tipo === 'error' ? 'alerta' : 'check'} />
            <span>{a.texto}</span>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAvisos = () => useContext(Contexto);
