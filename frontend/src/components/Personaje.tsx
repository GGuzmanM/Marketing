import { useState } from 'react';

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
  ada: 'Ada',         // calculadora: reportes (aún sin uso)
  bruno: 'Bruno',     // reloj: plazos (aún sin uso)
  gabo: 'Gabo',       // tableta: diseño (aún sin uso)
  tono: 'Toño',       // lista de control: revisiones (aún sin uso)
} as const;
export type NombrePersonaje = keyof typeof PERSONAJES;

const CLAVE = 'mkt_personajes';
const ocultos = () => localStorage.getItem(CLAVE) === 'no';

function aplicar() {
  if (ocultos()) document.documentElement.dataset.personajes = 'no';
  else delete document.documentElement.dataset.personajes;
}
aplicar();

export function usePersonajes() {
  const [visibles, setVisibles] = useState(() => !ocultos());
  const alternar = () => {
    if (visibles) localStorage.setItem(CLAVE, 'no');
    else localStorage.removeItem(CLAVE);
    aplicar();
    setVisibles(!visibles);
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
