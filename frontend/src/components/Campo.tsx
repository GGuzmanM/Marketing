import { useEffect, useRef, useState, type ReactNode } from 'react';
import { hoyISO } from '../services/formato';
import { Personaje, type NombrePersonaje } from './Personaje';

/** Etiqueta + control + ayuda o error, siempre con el mismo formato. */
export function Campo({ etiqueta, ayuda, error, obligatorio, children }: {
  etiqueta: string; ayuda?: string; error?: string; obligatorio?: boolean; children: ReactNode;
}) {
  return (
    <label className={`campo${error ? ' campo-error' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}{obligatorio && <span className="obligatorio"> *</span>}</span>
      {children}
      {error ? <span className="campo-mensaje" role="alert">{error}</span> : ayuda && <span className="campo-ayuda">{ayuda}</span>}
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
      {visibles.map((n, i) => <Avatar key={`${n}-${i}`} nombre={n} chico={chico} />)}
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

/** Número que sube suavemente con requestAnimationFrame desde el valor anterior. */
export function Numero({ valor }: { valor: number | undefined }) {
  const [visto, setVisto] = useState(valor ?? 0);
  const previoRef = useRef(0);

  useEffect(() => {
    if (valor === undefined) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      previoRef.current = valor;
      setVisto(valor);
      return;
    }
    const desde = previoRef.current;
    const diferencia = valor - desde;
    if (diferencia === 0) { setVisto(valor); return; }
    const inicio = performance.now();
    let cuadro = 0;
    const paso = (ahora: number) => {
      const avance = Math.min(1, (ahora - inicio) / 420);
      const actual = Math.round(desde + diferencia * (1 - (1 - avance) ** 3));
      setVisto(actual);
      if (avance < 1) cuadro = requestAnimationFrame(paso);
      else previoRef.current = valor;
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);

  return <>{valor === undefined ? '–' : visto}</>;
}

/** Días entre hoy y una fecha (negativo = ya pasó). */
const diasHasta = (fecha: string) => {
  const hoy = new Date(`${hoyISO()}T12:00:00`);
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
