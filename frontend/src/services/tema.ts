import { useEffect, useState } from 'react';

/**
 * Tema claro u oscuro. Por defecto sigue al equipo de la persona; si lo cambia,
 * la elección se guarda en ese navegador.
 */
type Tema = 'claro' | 'oscuro';
const CLAVE = 'mkt_tema';
const medio = window.matchMedia('(prefers-color-scheme: dark)');

const guardado = (): Tema | null => {
  const v = localStorage.getItem(CLAVE);
  return v === 'claro' || v === 'oscuro' ? v : null;
};
const efectivo = (): Tema => guardado() ?? (medio.matches ? 'oscuro' : 'claro');

function aplicar() {
  const elegido = guardado();
  if (elegido) document.documentElement.dataset.tema = elegido;
  else delete document.documentElement.dataset.tema;
}
aplicar();

export function useTema() {
  const [tema, setTema] = useState<Tema>(efectivo);
  useEffect(() => {
    const alCambiar = () => setTema(efectivo());
    medio.addEventListener('change', alCambiar);
    return () => medio.removeEventListener('change', alCambiar);
  }, []);
  const alternar = () => {
    const nuevo: Tema = tema === 'oscuro' ? 'claro' : 'oscuro';
    localStorage.setItem(CLAVE, nuevo);
    aplicar();
    setTema(nuevo);
  };
  return { tema, alternar };
}
