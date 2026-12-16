import { useEffect, useState } from 'react';
import { guardarLocal, leerLocal } from '../services/formato';

/**
 * Personajes de Limablue. Son un apoyo visual, no parte del contenido:
 * como mucho uno por pantalla, pequeño, quieto y elegido por lo que significa.
 * Cada persona puede ocultarlos (queda guardado en su navegador).
 */
export const PERSONAJES = {
  pietro: 'Pietro',   // saluda: inicio e ingreso
  pia: 'Pia',         // todo en orden: nada pendiente
  lola: 'Lola',       // escribe: guiones
  ramiro: 'Ramiro',   // lupa: búsquedas sin resultado
  rex: 'Rex',         // binoculares: filtros sin resultado
  ada: 'Ada',         // calculadora: auditoría / reportes
  bruno: 'Bruno',     // reloj: actividades / plazos
  gabo: 'Gabo',       // tableta: diseño / producción
  tono: 'Toño',       // lista de control: flujos y revisiones
} as const;
export type NombrePersonaje = keyof typeof PERSONAJES;

const CLAVE = 'mkt_personajes';
const EVENTO = 'mkt:personajes';
const ocultos = () => leerLocal(CLAVE) === 'no';

function aplicar() {
  if (ocultos()) document.documentElement.dataset.personajes = 'no';
  else delete document.documentElement.dataset.personajes;
}
aplicar();

export function usePersonajes() {
  const [visibles, setVisibles] = useState(() => !ocultos());
  useEffect(() => {
    const sync = () => setVisibles(!ocultos());
    window.addEventListener(EVENTO, sync);
    return () => window.removeEventListener(EVENTO, sync);
  }, []);
  const alternar = () => {
    if (visibles) guardarLocal(CLAVE, 'no');
    else guardarLocal(CLAVE, null);
    aplicar();
    setVisibles(!visibles);
    window.dispatchEvent(new Event(EVENTO));
  };
  return { visibles, alternar };
}

/** La imagen se pide solo si se va a ver: oculta por preferencia no descarga nada. */
export function Personaje({ quien, alto = 110, className = '' }: { quien: NombrePersonaje; alto?: number; className?: string }) {
  return (
    <img className={`personaje ${className}`} src={`/personajes/${quien}.webp`} alt="" aria-hidden="true"
      height={alto} loading="lazy" decoding="async" draggable={false} />
  );
}
