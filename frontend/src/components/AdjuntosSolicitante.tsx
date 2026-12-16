import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { ADJUNTO_SOLICITANTE, verTamano } from '../services/subidas';
import { Icono } from './Icono';

const extensionDe = (nombre: string) => (nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : '');
const MAXIMO_MB = ADJUNTO_SOLICITANTE.maximoBytes / 1024 / 1024;

const ES_IMAGEN = (a: File) => a.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extensionDe(a.name));

/** Reduce la imagen a un cuadro pequeño para mostrarla en la lista, sin cargar el original en la página. */
async function miniatura(archivo: File, lado = 112) {
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.max(lado / imagen.width, lado / imagen.height);
    const lienzo = document.createElement('canvas');
    lienzo.width = lado;
    lienzo.height = lado;
    const ctx = lienzo.getContext('2d')!;
    // Fondo claro para que los PNG con transparencia no salgan en negro al exportar a JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, lado, lado);
    const ancho = imagen.width * escala;
    const alto = imagen.height * escala;
    ctx.drawImage(imagen, (lado - ancho) / 2, (lado - alto) / 2, ancho, alto);
    imagen.close();
    return lienzo.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  }
}

/**
 * Imágenes (o un PDF) que la persona que pide elige para acompañar su solicitud o su respuesta.
 * Aquí solo se eligen: se envían cuando ella envía el formulario.
 */
export function AdjuntosSolicitante({ archivos, alCambiar, titulo, ayuda, deshabilitado, maximo = ADJUNTO_SOLICITANTE.porEnvio }: {
  archivos: File[];
  alCambiar: (archivos: File[]) => void;
  titulo: string;
  ayuda?: string;
  deshabilitado?: boolean;
  maximo?: number;
}) {
  const idCampo = useId();
  const [aviso, setAviso] = useState('');
  const [encima, setEncima] = useState(false);
  const profundidad = useRef(0);

  // Vista previa pequeña de cada imagen elegida; depura las que se quitan para no retener memoria
  const [vistas, setVistas] = useState(() => new Map<File, string>());
  useEffect(() => {
    let vigente = true;
    const activos = new Set(archivos);
    setVistas(prev => {
      let cambio = false;
      const siguiente = new Map<File, string>();
      prev.forEach((url, f) => {
        if (activos.has(f)) siguiente.set(f, url);
        else cambio = true;
      });
      return cambio ? siguiente : prev;
    });
    for (const a of archivos) {
      if (vistas.has(a) || !ES_IMAGEN(a)) continue;
      void miniatura(a).then(url => { if (vigente && url) setVistas(v => new Map(v).set(a, url)); });
    }
    return () => { vigente = false; };
  }, [archivos]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si se suelta el archivo fuera de la zona, el navegador no debe abrirlo y sacar a la persona del formulario
  useEffect(() => {
    const frenar = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', frenar);
    window.addEventListener('drop', frenar);
    return () => { window.removeEventListener('dragover', frenar); window.removeEventListener('drop', frenar); };
  }, []);

  const agregar = (lista: FileList | File[]) => {
    const rechazos: string[] = [];
    const nuevos: File[] = [];
    for (const a of lista) {
      if (!ADJUNTO_SOLICITANTE.extensiones.includes(extensionDe(a.name))) rechazos.push(`"${a.name}" no es una imagen ni un PDF`);
      else if (a.size > ADJUNTO_SOLICITANTE.maximoBytes) rechazos.push(`"${a.name}" pesa más de ${MAXIMO_MB} MB`);
      else if (!a.size) rechazos.push(`"${a.name}" está vacío`);
      else if (archivos.length + nuevos.length >= maximo) { rechazos.push(`solo se pueden adjuntar ${maximo} archivos`); break; }
      else if (![...archivos, ...nuevos].some(x => x.name === a.name && x.size === a.size)) nuevos.push(a);
    }
    setAviso(rechazos.length ? `No se agregó: ${rechazos.join('; ')}.` : '');
    if (nuevos.length) alCambiar([...archivos, ...nuevos]);
  };

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    profundidad.current = 0;
    setEncima(false);
    if (!deshabilitado && e.dataTransfer.files.length) agregar(e.dataTransfer.files);
  };
  const entrar = (e: DragEvent) => {
    if (deshabilitado || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    profundidad.current++;
    setEncima(true);
  };
  const salir = () => { if (--profundidad.current <= 0) { profundidad.current = 0; setEncima(false); } };

  return (
    <div className="campo">
      <span className="campo-etiqueta">{titulo}</span>
      {archivos.length < maximo && (
        <div className={`zona-archivos ${encima ? 'zona-encima' : ''}`} onDragEnter={entrar} onDragOver={e => e.preventDefault()} onDragLeave={salir} onDrop={soltar}>
          <span className="punto"><Icono nombre="subir" tamano={20} /></span>
          <span>
            <strong>{encima ? 'Suelte para adjuntar' : 'Arrastre aquí una imagen'}</strong>
            <span className="tenue"> o </span>
            <label htmlFor={idCampo} className="zona-elegir">elíjala de su equipo</label>
          </span>
          <input id={idCampo} type="file" multiple disabled={deshabilitado} className="oculto-accesible"
            accept={ADJUNTO_SOLICITANTE.extensiones.map(e => `.${e}`).join(',')}
            onChange={e => { if (e.target.files) agregar(e.target.files); e.target.value = ''; }} />
          <span className="campo-ayuda">
            {ayuda ? `${ayuda} ` : ''}Imágenes JPG, PNG, WEBP o GIF, o un PDF. Hasta {maximo} archivos de {MAXIMO_MB} MB cada uno.
          </span>
        </div>
      )}
      {aviso && <span className="campo-mensaje" role="alert">{aviso}</span>}
      {archivos.length > 0 && (
        <ul className="archivos">
          {archivos.map(a => (
            <li key={`${a.name}-${a.size}`} className="archivo">
              <span className="archivo-vista" aria-hidden="true">
                {vistas.has(a)
                  ? <img src={vistas.get(a)} alt="" />
                  : <span className="archivo-tipo"><Icono nombre="archivo" tamano={24} /><span>{extensionDe(a.name).toUpperCase()}</span></span>}
              </span>
              <div className="archivo-datos">
                <span className="archivo-nombre" title={a.name}>{a.name}</span>
                <span className="tenue">{verTamano(a.size)}</span>
              </div>
              <div className="archivo-acciones">
                <button type="button" className="boton-icono" disabled={deshabilitado} onClick={() => alCambiar(archivos.filter(x => x !== a))}
                  title={`Quitar ${a.name}`} aria-label={`Quitar ${a.name}`}>
                  <Icono nombre="x" tamano={17} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
