import { useEffect, useRef, type RefObject } from 'react';

interface EntradaCapa {
  id: number;
  bloqueante: boolean;
  alEscape: () => void;
}

let secuencia = 0;
let bloqueosScroll = 0;
const pila: EntradaCapa[] = [];
let oyenteActivo = false;

function alTeclaGlobal(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !pila.length) return;
  e.preventDefault();
  e.stopPropagation();
  pila[pila.length - 1].alEscape();
}

function asegurarOyente() {
  if (oyenteActivo) return;
  window.addEventListener('keydown', alTeclaGlobal);
  oyenteActivo = true;
}

function limpiarOyenteSiVacia() {
  if (!oyenteActivo || pila.length > 0) return;
  window.removeEventListener('keydown', alTeclaGlobal);
  oyenteActivo = false;
}

export function bloquearScroll() {
  bloqueosScroll += 1;
  if (bloqueosScroll === 1) document.body.style.overflow = 'hidden';
}

export function desbloquearScroll() {
  bloqueosScroll = Math.max(0, bloqueosScroll - 1);
  if (bloqueosScroll === 0) document.body.style.overflow = '';
}

/** ¿Hay algún modal, cajón o paleta abierto? */
export function hayCapaAbierta() {
  return pila.length > 0;
}

/** ¿Hay un modal bloqueante (diálogo de confirmación, visor o formulario modal) encima? */
export function hayCapaBloqueante() {
  return pila.some(c => c.bloqueante);
}

/** Comprueba si esta capa es actualmente la superior de la pila. */
export function esCapaSuperior(id: number) {
  return pila.length > 0 && pila[pila.length - 1].id === id;
}

const ENFOCABLES = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Coordina Escape en orden LIFO (solo cierra la capa superior), bloqueo de scroll
 * con contador de referencias, trampa de foco Tab/Shift+Tab y restauración de foco.
 */
export function useCapaModal(
  activa: boolean,
  contenedorRef: RefObject<HTMLElement | null>,
  alCerrar: () => void,
  opciones: { bloqueante?: boolean; autoFoco?: boolean } = {},
) {
  const { bloqueante = false, autoFoco = true } = opciones;
  const alCerrarRef = useRef(alCerrar);
  alCerrarRef.current = alCerrar;
  const idRef = useRef(0);

  useEffect(() => {
    if (!activa) return;
    const id = ++secuencia;
    idRef.current = id;
    const anterior = document.activeElement as HTMLElement | null;

    pila.push({ id, bloqueante, alEscape: () => alCerrarRef.current() });
    asegurarOyente();
    bloquearScroll();

    const atraparTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !esCapaSuperior(id)) return;
      const el = contenedorRef.current;
      if (!el) return;
      const lista = [...el.querySelectorAll<HTMLElement>(ENFOCABLES)].filter(n => n.offsetParent !== null);
      if (!lista.length) return;
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      const actual = document.activeElement as HTMLElement | null;
      if (!actual || !el.contains(actual)) {
        e.preventDefault();
        (e.shiftKey ? ultimo : primero).focus();
      } else if (e.shiftKey && actual === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && actual === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };

    window.addEventListener('keydown', atraparTab);

    if (autoFoco) {
      requestAnimationFrame(() => {
        const el = contenedorRef.current;
        if (!el || el.contains(document.activeElement)) return;
        const primero = el.querySelector<HTMLElement>(ENFOCABLES);
        if (primero) primero.focus();
        else el.focus();
      });
    }

    return () => {
      window.removeEventListener('keydown', atraparTab);
      const idx = pila.findIndex(c => c.id === id);
      if (idx >= 0) pila.splice(idx, 1);
      limpiarOyenteSiVacia();
      desbloquearScroll();
      if (anterior && document.contains(anterior)) anterior.focus();
    };
  }, [activa, bloqueante, autoFoco, contenedorRef]);

  return idRef;
}
