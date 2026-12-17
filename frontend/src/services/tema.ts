import { useEffect, useState } from 'react';

/**
 * Tema claro u oscuro. Por defecto sigue al equipo de la persona; si lo cambia,
 * la elección se guarda en ese navegador.
 */
type Tema = 'claro' | 'oscuro';
const CLAVE = 'mkt_tema';
const medio = window.matchMedia('(prefers-color-scheme: dark)');

const guardado = (): Tema | null => {
  try {
    const v = localStorage.getItem(CLAVE);
    return v === 'claro' || v === 'oscuro' ? v : null;
  } catch {
    return null;
  }
};
const efectivo = (): Tema => guardado() ?? (medio.matches ? 'oscuro' : 'claro');

function aplicar() {
  const elegido = guardado();
  if (elegido) document.documentElement.dataset.tema = elegido;
  else delete document.documentElement.dataset.tema;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', efectivo() === 'oscuro' ? '#12161b' : '#1F4E79');
}
aplicar();

const EVENTO = 'mkt:tema';

export function useTema() {
  const [tema, setTema] = useState<Tema>(efectivo);
  useEffect(() => {
    const alCambiar = () => { aplicar(); setTema(efectivo()); };
    medio.addEventListener('change', alCambiar);
    window.addEventListener(EVENTO, alCambiar);
    return () => {
      medio.removeEventListener('change', alCambiar);
      window.removeEventListener(EVENTO, alCambiar);
    };
  }, []);
  const alternar = () => {
    const nuevo: Tema = efectivo() === 'oscuro' ? 'claro' : 'oscuro';
    try { localStorage.setItem(CLAVE, nuevo); } catch { /* navegación privada */ }
    aplicar();
    setTema(nuevo);
    window.dispatchEvent(new Event(EVENTO));
  };
  return { tema, alternar };
}
