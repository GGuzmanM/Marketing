import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { api, mensajeDe, type ArchivoVista, type DestinoArchivo } from '../services/api';
import { esCapaSuperior, useCapaModal } from '../services/capas';
import { copiarTexto } from '../services/formato';
import { claseDe, subirArchivo, urlArchivo, urlMiniatura, verTamano, type ArchivoSubido } from '../services/subidas';
import { Icono } from './Icono';
import { useAvisos } from './Avisos';
import { useDialogo } from './Dialogo';

interface EnCurso {
  id: number;
  archivo: File;
  enviado: number;
  estado: 'espera' | 'subiendo' | 'error';
  error?: string;
  reintento?: number;
  control: AbortController;
}

let siguienteId = 1;

/**
 * Zona para subir archivos: se arrastran aquí (o se eligen) y el sistema los guarda en la NAS,
 * en la carpeta que corresponde y con el nombre ordenado. Nadie elige carpeta.
 */
export function ZonaArchivos({ destino, archivos, alCambiar, alSubir, alQuitar, puedeDescargar, puedeQuitar, unico, titulo, ayuda }: {
  destino: DestinoArchivo;
  archivos: ArchivoVista[];
  alCambiar: () => void;
  alSubir?: (a: ArchivoSubido) => void;
  alQuitar?: (a: ArchivoVista) => void;
  puedeDescargar: boolean;
  puedeQuitar?: (a: ArchivoVista) => boolean;
  /** Un solo archivo (por ejemplo, la captura que respalda una decisión) */
  unico?: boolean;
  titulo?: string;
  ayuda?: string;
}) {
  const avisar = useAvisos();
  const { confirmar } = useDialogo();
  const idCampo = useId();
  const [cola, setCola] = useState<EnCurso[]>([]);
  const colaRef = useRef<EnCurso[]>([]);
  const trabajando = useRef(false);
  const montadoRef = useRef(true);
  const destinoRef = useRef(destino);
  destinoRef.current = destino;
  const [encima, setEncima] = useState(false);
  const profundidad = useRef(0);

  const mutar = useCallback((cambio: (c: EnCurso[]) => EnCurso[]) => {
    colaRef.current = cambio(colaRef.current);
    if (montadoRef.current) setCola(colaRef.current);
  }, []);
  const marcar = useCallback((id: number, cambios: Partial<EnCurso>) => mutar(c => c.map(x => (x.id === id ? { ...x, ...cambios } : x))), [mutar]);

  // De uno en uno: así un video grande no compite con los demás por la red
  const procesar = useCallback(async () => {
    if (trabajando.current) return;
    trabajando.current = true;
    for (;;) {
      const s = colaRef.current.find(x => x.estado === 'espera');
      if (!s) break;
      marcar(s.id, { estado: 'subiendo' });
      try {
        const listo = await subirArchivo(s.archivo, destinoRef.current, {
          alAvanzar: enviado => marcar(s.id, { enviado, reintento: undefined }),
          alReintentar: reintento => marcar(s.id, { reintento }),
          senal: s.control.signal,
        });
        if (!montadoRef.current) break;
        mutar(c => c.filter(x => x.id !== s.id));
        avisar(listo.duplicadoDe
          ? `"${listo.nombre}" se guardó. Ojo: el mismo archivo ya estaba en ${listo.duplicadoDe.trabajo ?? listo.duplicadoDe.ticket ?? 'otro lugar'}.`
          : `"${listo.nombre}" se guardó en la NAS.`);
        alSubir?.(listo);
        alCambiar();
      } catch (e) {
        if (!montadoRef.current) break;
        if ((e as Error).name === 'AbortError') mutar(c => c.filter(x => x.id !== s.id));
        else marcar(s.id, { estado: 'error', error: mensajeDe(e) });
      }
    }
    trabajando.current = false;
  }, [alCambiar, alSubir, avisar, marcar, mutar]);

  const agregar = (lista: FileList | File[]) => {
    let elegidos = [...lista];
    // Una carpeta arrastrada llega como un elemento vacío y sin tipo
    const carpetas = elegidos.filter(f => f.size === 0 && !f.type);
    if (carpetas.length) avisar('Las carpetas no se suben tal cual: comprímalas en un .zip o arrastre los archivos.', 'error');
    elegidos = elegidos.filter(f => !carpetas.includes(f));
    if (unico) elegidos = elegidos.slice(0, 1);
    if (!elegidos.length) return;
    mutar(c => [...c, ...elegidos.map(archivo => ({ id: siguienteId++, archivo, enviado: 0, estado: 'espera' as const, control: new AbortController() }))]);
    void procesar();
  };

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    profundidad.current = 0;
    setEncima(false);
    if (e.dataTransfer.files.length) agregar(e.dataTransfer.files);
  };
  const entrar = (e: DragEvent) => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    profundidad.current++;
    setEncima(true);
  };
  const salir = () => { if (--profundidad.current <= 0) { profundidad.current = 0; setEncima(false); } };

  const activas = cola.some(x => x.estado !== 'error');
  // Si se suelta el archivo fuera de la zona, el navegador no debe abrirlo y sacar a la persona del sistema
  useEffect(() => {
    const frenar = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', frenar);
    window.addEventListener('drop', frenar);
    return () => { window.removeEventListener('dragover', frenar); window.removeEventListener('drop', frenar); };
  }, []);
  useEffect(() => {
    if (!activas) return;
    const avisarSalida = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisarSalida);
    return () => window.removeEventListener('beforeunload', avisarSalida);
  }, [activas]);
  // Al salir de la pantalla se cancela lo que quede a medias
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      colaRef.current.forEach(x => x.control.abort());
    };
  }, []);

  const quitar = async (a: ArchivoVista) => {
    if (!(await confirmar({ titulo: `Quitar "${a.nombre}"`, texto: 'El archivo se quita de aquí y pasa a la papelera de la NAS.', aceptar: 'Quitar', peligro: true }))) return;
    try {
      await api.borrar(`/archivos/${a.uuid}`);
      avisar('Archivo quitado.');
      alQuitar?.(a);
      alCambiar();
    } catch (err) {
      avisar(mensajeDe(err), 'error');
    }
  };

  const lleno = unico && (archivos.length > 0 || cola.length > 0);

  return (
    <div className="campo">
      {titulo && <span className="campo-etiqueta">{titulo}</span>}
      {!lleno && (
        <div className={`zona-archivos ${encima ? 'zona-encima' : ''}`} onDragEnter={entrar} onDragOver={e => e.preventDefault()} onDragLeave={salir} onDrop={soltar}>
          <span className="punto"><Icono nombre="subir" tamano={20} /></span>
          <span>
            <strong>{encima ? 'Suelte para subir' : unico ? 'Arrastre aquí el archivo' : 'Arrastre aquí sus archivos'}</strong>
            <span className="tenue"> o </span>
            <label htmlFor={idCampo} className="zona-elegir">{unico ? 'elíjalo' : 'elíjalos'} de su equipo</label>
          </span>
          <input id={idCampo} type="file" multiple={!unico} className="oculto-accesible"
            onChange={e => { if (e.target.files) agregar(e.target.files); e.target.value = ''; }} />
          {ayuda && <span className="campo-ayuda">{ayuda}</span>}
        </div>
      )}

      {cola.length > 0 && (
        <ul className="subidas">
          {cola.map(s => {
            const avance = s.archivo.size ? Math.min(100, Math.round((s.enviado / s.archivo.size) * 100)) : 0;
            return (
              <li key={s.id} className={`subida ${s.estado === 'error' ? 'subida-error' : ''}`}>
                <div className="subida-cabecera">
                  <span className="archivo-nombre" title={s.archivo.name}>{s.archivo.name}</span>
                  <span className="tenue sin-corte">
                    {s.estado === 'error' ? 'No se subió'
                      : s.estado === 'espera' ? 'En espera'
                      : s.reintento ? `Se cortó la red, reintentando (${s.reintento})…`
                      : avance >= 100 ? 'Guardando en la NAS…'
                      : `${verTamano(s.enviado)} de ${verTamano(s.archivo.size)} · ${avance}%`}
                  </span>
                </div>
                {s.estado !== 'error' && (
                  <div className="barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={avance} aria-label={`Subiendo ${s.archivo.name}`}>
                    <span style={{ width: `${avance}%` }} />
                  </div>
                )}
                {s.error && <span className="campo-mensaje" role="alert">{s.error}</span>}
                <div className="botonera" style={{ gap: '.35rem' }}>
                  {s.estado === 'error' && (
                    <button type="button" className="boton boton-chico boton-secundario"
                      onClick={() => { marcar(s.id, { estado: 'espera', error: undefined, enviado: 0, control: new AbortController() }); void procesar(); }}>
                      Reintentar
                    </button>
                  )}
                  <button type="button" className="boton boton-chico boton-secundario"
                    onClick={() => (s.estado === 'subiendo' ? s.control.abort() : mutar(c => c.filter(x => x.id !== s.id)))}>
                    {s.estado === 'error' ? 'Descartar' : 'Cancelar'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ListaArchivos archivos={archivos} puedeDescargar={puedeDescargar} alQuitar={a => (puedeQuitar?.(a) ? () => quitar(a) : undefined)} />
    </div>
  );
}

const ES_VISOR = (a: ArchivoVista) => ['imagen', 'video', 'audio'].includes(claseDe(a.extension));

/** Archivos ya guardados: miniatura o tipo, nombre y peso. Las imágenes, videos y audios se abren en el visor galería. */
export function ListaArchivos({ archivos, puedeDescargar, alQuitar }: {
  archivos: ArchivoVista[];
  puedeDescargar: boolean;
  alQuitar?: (a: ArchivoVista) => (() => void) | undefined;
}) {
  const [viendoUuid, setViendoUuid] = useState<string | null>(null);
  const galeria = useMemo(() => archivos.filter(ES_VISOR), [archivos]);
  const indice = viendoUuid ? galeria.findIndex(a => a.uuid === viendoUuid) : -1;

  if (!archivos.length) return null;

  const abrir = (a: ArchivoVista) => {
    const clase = claseDe(a.extension);
    if (clase === 'imagen' || clase === 'video' || clase === 'audio') setViendoUuid(a.uuid);
    else if (clase === 'pdf' || clase === 'texto') window.open(urlArchivo(a.uuid), '_blank', 'noopener');
    else if (puedeDescargar) {
      const enlace = document.createElement('a');
      enlace.href = urlArchivo(a.uuid, true);
      enlace.download = a.nombre;
      enlace.click();
    }
  };

  return (
    <>
      <ul className="archivos">
        {archivos.map(a => {
          const clase = claseDe(a.extension);
          const abrible = clase !== 'otro' || puedeDescargar;
          const quitar = alQuitar?.(a);
          const etiquetaVista = clase === 'otro'
            ? (puedeDescargar ? `Descargar ${a.nombre}` : `${a.nombre} (no se puede previsualizar)`)
            : `Ver ${a.nombre}`;
          return (
            <li key={a.uuid} className="archivo">
              <button type="button" className="archivo-vista" onClick={() => abrir(a)} disabled={!abrible}
                title={etiquetaVista} aria-label={etiquetaVista}>
                {a.tiene_miniatura
                  ? <img src={urlMiniatura(a.uuid)} alt="" loading="lazy" />
                  : <span className="archivo-tipo"><Icono nombre={clase === 'video' ? 'video' : 'archivo'} tamano={24} /><span>{a.extension.toUpperCase() || 'ARCHIVO'}</span></span>}
              </button>
              <div className="archivo-datos">
                <span className="archivo-nombre" title={a.nombre}>{a.nombre}</span>
                <span className="tenue">
                  {verTamano(a.tamano_bytes)}{a.ancho_px && a.alto_px ? ` · ${a.ancho_px}×${a.alto_px}` : ''}{a.subido_por ? ` · ${a.subido_por.split(' ')[0]}` : ''}
                </span>
              </div>
              <div className="archivo-acciones">
                {puedeDescargar && (
                  <a className="boton-icono" href={urlArchivo(a.uuid, true)} download={a.nombre} title={`Descargar ${a.nombre}`} aria-label={`Descargar ${a.nombre}`}>
                    <Icono nombre="descargar" tamano={17} />
                  </a>
                )}
                {quitar && (
                  <button type="button" className="boton-icono" onClick={quitar} title={`Quitar ${a.nombre}`} aria-label={`Quitar ${a.nombre}`}>
                    <Icono nombre="papelera" tamano={17} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {indice >= 0 && (
        <Visor
          archivo={galeria[indice]}
          posicion={galeria.length > 1 ? { actual: indice + 1, total: galeria.length } : undefined}
          alAnterior={galeria.length > 1 ? () => setViendoUuid(galeria[(indice - 1 + galeria.length) % galeria.length].uuid) : undefined}
          alSiguiente={galeria.length > 1 ? () => setViendoUuid(galeria[(indice + 1) % galeria.length].uuid) : undefined}
          puedeDescargar={puedeDescargar}
          alCerrar={() => setViendoUuid(null)}
        />
      )}
    </>
  );
}

/** Visor a pantalla completa de una imagen, video o audio. */
export function Visor({ archivo, posicion, alAnterior, alSiguiente, puedeDescargar, alCerrar }: {
  archivo: ArchivoVista;
  posicion?: { actual: number; total: number };
  alAnterior?: () => void;
  alSiguiente?: () => void;
  puedeDescargar: boolean;
  alCerrar: () => void;
}) {
  const clase = claseDe(archivo.extension);
  const [fallo, setFallo] = useState(false);
  const [zoom, setZoom] = useState(false);
  const visorRef = useRef<HTMLDivElement>(null);
  const alAnteriorRef = useRef(alAnterior);
  const alSiguienteRef = useRef(alSiguiente);
  alAnteriorRef.current = alAnterior;
  alSiguienteRef.current = alSiguiente;

  useEffect(() => {
    setFallo(false);
    setZoom(false);
  }, [archivo.uuid]);

  const capaIdRef = useCapaModal(true, visorRef, alCerrar, { bloqueante: true });

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!esCapaSuperior(capaIdRef.current)) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'VIDEO' || tag === 'AUDIO' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft' && alAnteriorRef.current) { e.preventDefault(); alAnteriorRef.current(); }
      else if (e.key === 'ArrowRight' && alSiguienteRef.current) { e.preventDefault(); alSiguienteRef.current(); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [capaIdRef]);

  const meta = [verTamano(archivo.tamano_bytes), archivo.ancho_px && archivo.alto_px ? `${archivo.ancho_px}×${archivo.alto_px}` : null, archivo.subido_por].filter(Boolean).join(' · ');

  return createPortal(
    <div className="velo velo-visor" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <div ref={visorRef} tabIndex={-1} className="visor entrar" role="dialog" aria-modal="true" aria-label={archivo.nombre}>
        <div className="visor-barra">
          <div style={{ minWidth: 0 }}>
            <span className="archivo-nombre" style={{ display: 'block' }} title={archivo.nombre}>{archivo.nombre}</span>
            <span className="tenue" style={{ fontSize: '.78rem' }}>{posicion ? `${posicion.actual} de ${posicion.total} · ` : ''}{meta}</span>
          </div>
          <span className="botonera" style={{ flexWrap: 'nowrap', gap: '.25rem' }}>
            {alAnterior && (
              <button type="button" className="boton-icono" onClick={alAnterior} title="Anterior (←)" aria-label="Archivo anterior">
                <Icono nombre="atras" tamano={17} />
              </button>
            )}
            {alSiguiente && (
              <button type="button" className="boton-icono girado" onClick={alSiguiente} title="Siguiente (→)" aria-label="Archivo siguiente">
                <Icono nombre="atras" tamano={17} />
              </button>
            )}
            {clase === 'imagen' && !fallo && (
              <button type="button" className="boton boton-chico boton-secundario" onClick={() => setZoom(z => !z)}>
                {zoom ? 'Ajustar' : '100%'}
              </button>
            )}
            {puedeDescargar && (
              <a className="boton boton-chico boton-secundario" href={urlArchivo(archivo.uuid, true)} download={archivo.nombre}>
                <Icono nombre="descargar" tamano={16} />Descargar
              </a>
            )}
            <button type="button" className="boton-icono" onClick={alCerrar} title="Cerrar (Esc)" aria-label="Cerrar" autoFocus>
              <Icono nombre="x" />
            </button>
          </span>
        </div>
        <div className={`visor-cuerpo ${zoom ? 'visor-zoom' : ''}`}>
          {fallo ? (
            <p className="aviso aviso-alerta">
              Este navegador no puede reproducir el archivo tal como está{puedeDescargar ? '. Descárguelo para verlo.' : '.'}
            </p>
          ) : clase === 'imagen' ? (
            <img src={urlArchivo(archivo.uuid)} alt={archivo.nombre} onClick={() => setZoom(z => !z)}
              style={{ cursor: zoom ? 'zoom-out' : 'zoom-in' }} onError={() => setFallo(true)} />
          ) : clase === 'video' ? (
            <video src={urlArchivo(archivo.uuid)} controls playsInline preload="metadata" onError={() => setFallo(true)} />
          ) : (
            <audio src={urlArchivo(archivo.uuid)} controls onError={() => setFallo(true)} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Para los botones "copiar la ruta" de una carpeta de la NAS. */
export function CopiarRuta({ ruta }: { ruta: string }) {
  const avisar = useAvisos();
  const copiar = async () => {
    if (await copiarTexto(ruta)) {
      avisar('Ruta copiada. Péguela en la barra del Explorador de Windows.');
    } else {
      avisar('No se pudo copiar. Seleccione la ruta y cópiela a mano.', 'error');
    }
  };
  return (
    <span className="ruta-nas">
      <code title={ruta}>{ruta}</code>
      <button type="button" className="boton-icono" onClick={copiar} title="Copiar la ruta" aria-label="Copiar la ruta de la carpeta">
        <Icono nombre="copiar" tamano={16} />
      </button>
    </span>
  );
}
