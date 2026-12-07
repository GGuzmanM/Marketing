import { useEffect, useState, type ReactNode } from 'react';
import { Personaje, type NombrePersonaje } from './Personaje';

/** Etiqueta + control + ayuda o error, siempre con el mismo formato. */
export function Campo({ etiqueta, ayuda, error, obligatorio, children }: {
  etiqueta: string; ayuda?: string; error?: string; obligatorio?: boolean; children: ReactNode;
}) {
  return (
    <label className={`campo${error ? ' campo-error' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}{obligatorio && <span className="obligatorio"> *</span>}</span>
      {children}
      {error ? <span className="campo-mensaje">{error}</span> : ayuda && <span className="campo-ayuda">{ayuda}</span>}
    </label>
  );
}

export function EstadoEtiqueta({ estado, texto }: { estado: string; texto: string }) {
  return <span className={`estado estado-${estado}`}>{texto}</span>;
}

/** El mismo nombre da siempre el mismo color (6 tonos de la paleta). */
const tonoDe = (nombre: string) => {
  let suma = 0;
  for (const letra of nombre.trim().toLowerCase()) suma = (suma * 31 + letra.codePointAt(0)!) >>> 0;
  return suma % 6;
};

/** Iniciales en un círculo de color, para reconocer a las personas de un vistazo. */
export function Avatar({ nombre, chico, grande }: { nombre: string; chico?: boolean; grande?: boolean }) {
  const partes = nombre.trim().split(/\s+/);
  const iniciales = ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  return (
    <span className={`avatar avatar-t${tonoDe(nombre)} ${chico ? 'avatar-chico' : ''} ${grande ? 'avatar-grande' : ''}`} title={nombre} aria-hidden="true">
      {iniciales || '?'}
    </span>
  );
}

/** Avatares apilados de quienes hacen un trabajo; el primero es el responsable. */
export function Equipo({ nombres, max = 3, chico = true }: { nombres: string[]; max?: number; chico?: boolean }) {
  const visibles = nombres.slice(0, nombres.length > max ? max - 1 : max);
  const resto = nombres.length - visibles.length;
  return (
    <span className="equipo" title={nombres.join(', ')}>
      {visibles.map(n => <Avatar key={n} nombre={n} chico={chico} />)}
      {resto > 0 && <span className={`avatar avatar-mas ${chico ? 'avatar-chico' : ''}`} aria-hidden="true">+{resto}</span>}
    </span>
  );
}

/** "Diego", "Diego y Camila" o "Diego y 2 más": quiénes hacen el trabajo, en corto. */
export function nombresEquipo(responsable: string, equipo: string[]) {
  const primero = (n: string) => n.split(' ')[0];
  if (!equipo.length) return primero(responsable);
  return equipo.length === 1 ? `${primero(responsable)} y ${primero(equipo[0])}` : `${primero(responsable)} y ${equipo.length} más`;
}

/** Número que sube hasta su valor al aparecer. Si la persona pidió menos movimiento, se muestra de frente. */
export function Numero({ valor }: { valor: number | undefined }) {
  const [visto, setVisto] = useState(0);
  useEffect(() => {
    if (valor === undefined) return;
    if (valor <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setVisto(valor); return; }
    const inicio = Date.now();
    const reloj = setInterval(() => {
      const avance = Math.min(1, (Date.now() - inicio) / 450);
      setVisto(Math.round(valor * (1 - (1 - avance) ** 3)));
      if (avance >= 1) clearInterval(reloj);
    }, 30);
    return () => clearInterval(reloj);
  }, [valor]);
  return <>{valor === undefined ? '–' : visto}</>;
}

/** Días entre hoy y una fecha (negativo = ya pasó). */
const diasHasta = (fecha: string) => {
  const hoy = new Date(`${new Date().toLocaleDateString('en-CA')}T12:00:00`);
  return Math.round((new Date(`${fecha.slice(0, 10)}T12:00:00`).getTime() - hoy.getTime()) / 86_400_000);
};

/**
 * Fecha de compromiso con una pista de cuánto falta: "hoy", "mañana", "en 3 días", "atrasada 2 días".
 * Si lo que se muestra ya terminó (cerrado), solo va la fecha.
 */
export function Plazo({ fecha, texto, cerrado }: { fecha: string | null; texto: string; cerrado?: boolean }) {
  if (!fecha) return <span className="tenue">Sin fecha</span>;
  const dias = diasHasta(fecha);
  const pista = cerrado ? null
    : dias < 0 ? { tono: 'rojo', texto: `Atrasada ${-dias} ${dias === -1 ? 'día' : 'días'}` }
      : dias === 0 ? { tono: 'ambar', texto: 'Vence hoy' }
        : dias === 1 ? { tono: 'ambar', texto: 'Vence mañana' }
          : dias <= 7 ? { tono: 'gris', texto: `En ${dias} días` } : null;
  return (
    <span className="plazo">
      <span className="sin-corte">{texto}</span>
      {pista && <span className={`plazo-pista plazo-${pista.tono}`}>{pista.texto}</span>}
    </span>
  );
}

/** Mensaje amable cuando no hay nada que mostrar. */
export function Vacio({ titulo, children, icono, alDia, personaje }: {
  titulo: string; children?: ReactNode; icono?: ReactNode; alDia?: boolean; personaje?: NombrePersonaje;
}) {
  return (
    <div className={`vacio ${alDia ? 'vacio-ok' : ''}`}>
      {personaje && <Personaje quien={personaje} alto={104} />}
      {icono}
      <strong>{titulo}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

/** Líneas de carga: evitan el salto de "Cargando…" a contenido. */
export function Esqueleto({ lineas = 4 }: { lineas?: number }) {
  return (
    <div className="esqueleto" aria-label="Cargando">
      {Array.from({ length: lineas }, (_, i) => <span key={i} style={{ width: `${92 - (i % 3) * 18}%` }} />)}
    </div>
  );
}
