import type { ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';

/**
 * Cabecera de una pantalla: ícono del módulo, título, una línea que explica para qué sirve
 * y, a la derecha, los botones principales. Todas las pantallas de lista la usan igual.
 */
export function Cabecera({ icono, titulo, children, acciones, tono }: {
  icono: NombreIcono; titulo: string; children?: ReactNode; acciones?: ReactNode;
  /** Color del ícono (azul, verde, ambar, rojo, violeta, turquesa, rosa). Sin él va el azul del sistema. */
  tono?: string;
}) {
  return (
    <header className={`cabecera ${tono ? `tono-${tono}` : ''}`}>
      <span className="cabecera-icono"><Icono nombre={icono} tamano={22} /></span>
      <div className="cabecera-texto">
        <h1>{titulo}</h1>
        {children && <p>{children}</p>}
      </div>
      {acciones && <div className="botonera">{acciones}</div>}
    </header>
  );
}

/** Línea corta con el total de lo que se está viendo ("12 solicitudes · 3 urgentes"). */
export function Resumen({ partes }: { partes: (string | false | null | undefined)[] }) {
  const visibles = partes.filter(Boolean) as string[];
  if (!visibles.length) return null;
  return (
    <p className="resumen">
      {visibles.map((t, i) => <span key={t} className={i === 0 ? 'resumen-total' : ''}>{t}</span>)}
    </p>
  );
}

/** "1 solicitud" / "3 solicitudes". */
export const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
