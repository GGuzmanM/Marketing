import type { ReactNode } from 'react';

/** Íconos de línea propios (sin dependencias externas ni descargas). */
const TRAZOS = {
  inicio: <><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>,
  solicitudes: <><path d="M4 13l2.5-8h11L20 13v6H4z" /><path d="M4 13h5a3 3 0 0 0 6 0h5" /></>,
  catalogos: <><path d="M8 6h12M8 12h12M8 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>,
  usuarios: <><circle cx="9.5" cy="7.5" r="3.5" /><path d="M3 20v-1a4 4 0 0 1 4-4h5a4 4 0 0 1 4 4v1" /><path d="M16 4.3a3.5 3.5 0 0 1 0 6.4M21 20v-1a4 4 0 0 0-3-3.85" /></>,
  delegaciones: <><path d="M4 8h14l-3-3" /><path d="M20 16H6l3 3" /></>,
  auditoria: <><path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></>,
  sol: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>,
  luna: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  salir: <><path d="M10 4H5v16h5" /><path d="M15 8l4 4-4 4M19 12H9" /></>,
  mas: <path d="M12 5v14M5 12h14" />,
  cara: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4 4 0 0 0 7 0" /><path d="M9 10h.01M15 10h.01" /></>,
  buscar: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  reloj: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  tablero: <><rect x="4" y="5" width="4.5" height="14" rx="1" /><rect x="9.75" y="5" width="4.5" height="9" rx="1" /><rect x="15.5" y="5" width="4.5" height="11" rx="1" /></>,
  lista: <path d="M4 6h16M4 12h16M4 18h16" />,
  alerta: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>,
  atras: <path d="M15 6l-6 6 6 6" />,
  llave: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16.5 6.5l3 3" /></>,
  ojo: <><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  copiar: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 0 1 1-1h10" /></>,
  externo: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5H5V6h5" /></>,
  calendario: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  usuario: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" /></>,
  produccion: <><path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 7l3 3" /></>,
  trabajos: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
  aprobar: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  pausa: <path d="M9 6v12M15 6v12" />,
  comentario: <path d="M5 5h14v10H10l-5 4z" />,
  guion: <><path d="M7 3h8l4 4v14H7z" /><path d="M10 11h6M10 15h6M15 3v4h4" /></>,
  subir: <><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5" /><path d="M5 16v3h14v-3" /></>,
  descargar: <><path d="M12 5v11M7.5 11.5L12 16l4.5-4.5" /><path d="M5 19h14" /></>,
  archivo: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></>,
  video: <><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M10 9.5v5l4.5-2.5z" /></>,
  papelera: <><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" /></>,
  carpeta: <path d="M3.5 7.5v10a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9.5A1.5 1.5 0 0 0 19 8h-7l-2-2.5H5A1.5 1.5 0 0 0 3.5 7z" />,
  disco: <><rect x="3.5" y="5" width="17" height="6" rx="1.5" /><rect x="3.5" y="13" width="17" height="6" rx="1.5" /><path d="M7 8h.01M7 16h.01" /></>,
  editar: <><path d="M5 19l1-4L16.5 4.5l3 3L9 18z" /><path d="M5 19h14" /></>,
  abajo: <path d="M6 9l6 6 6-6" />,
  flecha: <path d="M5 12h14M13 6l6 6-6 6" />,
  flujo: <><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M6 8.5V14a4 4 0 0 0 4 4h5.5" /></>,
  organigrama: <><rect x="9" y="3.5" width="6" height="4.5" rx="1" /><rect x="3.5" y="16" width="6" height="4.5" rx="1" /><rect x="14.5" y="16" width="6" height="4.5" rx="1" /><path d="M12 8v4M6.5 16v-4h11v4" /></>,
  edificio: <><path d="M5 21V5.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1V21" /><path d="M15 10h3a1 1 0 0 1 1 1v10M3 21h18M8.5 8.5h3M8.5 12h3M8.5 15.5h3" /></>,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  megafono: <><path d="M4 10v4h3l8 4V6l-8 4z" /><path d="M18 9.5a3.5 3.5 0 0 1 0 5M8 14.5l1 4.5" /></>,
  caja: <><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>,
  candado: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9 4.5v15" /></>,
  grafica: <><path d="M4 19h16" /><path d="M7 15v-4M12 15V7M17 15v-6" /></>,
} satisfies Record<string, ReactNode>;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, tamano = 18 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg className="icono" width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZOS[nombre]}
    </svg>
  );
}
