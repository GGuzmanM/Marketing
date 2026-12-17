import { useEffect, useRef, useState } from 'react';
import { copiarTexto } from '../services/formato';
import { useAvisos } from './Avisos';
import { Icono, type NombreIcono } from './Icono';

interface GuiaInfo {
  titulo: string;
  texto: string;
  tono: 'azul' | 'ambar' | 'violeta' | 'turquesa' | 'verde' | 'rojo';
  icono: NombreIcono;
}

const GUIA_TICKET: Record<string, GuiaInfo> = {
  nuevo: {
    titulo: 'Recién ingresada',
    texto: 'Siguiente paso: revisar el pedido y aprobarlo para pasarlo a producción (o pedir más información si falta detalle).',
    tono: 'ambar',
    icono: 'reloj',
  },
  por_aprobar: {
    titulo: 'Esperando aprobación',
    texto: 'Siguiente paso: decisión de aprobación definiendo el área de Marketing y el plazo acordado.',
    tono: 'ambar',
    icono: 'aprobar',
  },
  requiere_info: {
    titulo: 'Pausada por falta de información',
    texto: 'Siguiente paso: esperar la respuesta del solicitante o registrar la aclaración para retomar la aprobación.',
    tono: 'rojo',
    icono: 'alerta',
  },
  aprobado: {
    titulo: 'Aprobada y lista para producir',
    texto: 'Siguiente paso: crear el trabajo o las piezas en producción vinculadas a esta solicitud.',
    tono: 'azul',
    icono: 'produccion',
  },
  en_produccion: {
    titulo: 'En producción con el equipo',
    texto: 'Siguiente paso: completar y aprobar los trabajos vinculados; al terminar, pasará a validación del solicitante.',
    tono: 'violeta',
    icono: 'trabajos',
  },
  por_validar: {
    titulo: 'Lista para validación',
    texto: 'Siguiente paso: obtener la conformidad del solicitante (por enlace o registrada aquí) para cerrar la solicitud.',
    tono: 'turquesa',
    icono: 'check',
  },
  cerrado: {
    titulo: 'Solicitud cerrada',
    texto: 'Proceso completado. Todo el historial, entregables y conformidad quedaron registrados.',
    tono: 'verde',
    icono: 'check',
  },
  rechazado: {
    titulo: 'Solicitud rechazada',
    texto: 'No pasó a producción. El motivo y el historial quedan guardados para consulta.',
    tono: 'rojo',
    icono: 'x',
  },
  cancelado: {
    titulo: 'Solicitud cancelada',
    texto: 'Detenida antes del cierre. Se conserva todo lo registrado hasta el momento.',
    tono: 'rojo',
    icono: 'x',
  },
  duplicado: {
    titulo: 'Marcada como duplicada',
    texto: 'El seguimiento continúa en la solicitud original vinculada.',
    tono: 'azul',
    icono: 'copiar',
  },
};

export function GuiaTicket({ estado }: { estado: string }) {
  const info = GUIA_TICKET[estado];
  if (!info) return null;
  return (
    <div className={`guia-proceso tono-${info.tono}`} role="note">
      <span className="guia-icono"><Icono nombre={info.icono} tamano={16} /></span>
      <div className="guia-cuerpo">
        <strong>{info.titulo}</strong>
        <span>{info.texto}</span>
      </div>
    </div>
  );
}

export function GuiaTrabajo({ estado, etapaActual, tieneRevision }: {
  estado: string; etapaActual?: string | null; tieneRevision?: boolean;
}) {
  let info: GuiaInfo | null = null;
  if (estado === 'pendiente') {
    info = {
      titulo: 'Listo para iniciar',
      texto: 'Siguiente paso: presione "Iniciar trabajo" para activar la primera etapa del flujo.',
      tono: 'azul',
      icono: 'produccion',
    };
  } else if (estado === 'en_curso') {
    info = {
      titulo: etapaActual ? `En curso · ${etapaActual}` : 'En producción',
      texto: 'Siguiente paso: trabajar el borrador o adjuntar el material de la etapa actual y enviarlo a revisión.',
      tono: 'violeta',
      icono: 'editar',
    };
  } else if (estado === 'en_revision') {
    info = {
      titulo: tieneRevision ? 'Espera su decisión ahora' : 'En revisión de aprobación',
      texto: tieneRevision
        ? 'Siguiente paso: revise el material o guion y registre su decisión (Aprobar, Observar o Rechazar).'
        : 'Siguiente paso: esperar la decisión del aprobador asignado para avanzar de etapa.',
      tono: 'ambar',
      icono: 'aprobar',
    };
  } else if (estado === 'por_corregir') {
    info = {
      titulo: 'Volvió con observaciones',
      texto: 'Siguiente paso: revise el comentario de observación, ajuste la nueva versión y vuelva a enviarla a revisión.',
      tono: 'rojo',
      icono: 'alerta',
    };
  } else if (estado === 'en_pausa') {
    info = {
      titulo: 'Trabajo en pausa',
      texto: 'El flujo está detenido temporalmente. Puede reanudarlo en cualquier momento.',
      tono: 'ambar',
      icono: 'pausa',
    };
  } else if (estado === 'aprobado') {
    info = {
      titulo: 'Trabajo aprobado y cerrado',
      texto: 'Todas las etapas fueron aprobadas. Las versiones y archivos finales quedan guardados en el historial.',
      tono: 'verde',
      icono: 'check',
    };
  } else if (estado === 'publicado' || estado === 'entregado') {
    info = {
      titulo: estado === 'publicado' ? 'Pieza publicada' : 'Pieza entregada',
      texto: 'Flujo finalizado con éxito. Las versiones y archivos quedan respaldados en el historial.',
      tono: 'verde',
      icono: 'check',
    };
  } else if (estado === 'descartado') {
    info = {
      titulo: 'Trabajo descartado',
      texto: 'El trabajo fue cerrado sin entrega. Se conserva todo lo avanzado como referencia.',
      tono: 'rojo',
      icono: 'x',
    };
  }

  if (!info) return null;
  return (
    <div className={`guia-proceso tono-${info.tono}`} role="note">
      <span className="guia-icono"><Icono nombre={info.icono} tamano={16} /></span>
      <div className="guia-cuerpo">
        <strong>{info.titulo}</strong>
        <span>{info.texto}</span>
      </div>
    </div>
  );
}

/** Código clickeable con copiado rápido en 1 clic (útil para compartir por chat o ubicar en la NAS). */
export function CodigoCopiable({ codigo }: { codigo: string }) {
  const avisar = useAvisos();
  const [copiado, setCopiado] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); }, []);

  const copiar = async () => {
    const ok = await copiarTexto(codigo);
    if (ok) {
      setCopiado(true);
      avisar(`Código ${codigo} copiado.`);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiado(false), 1800);
    } else {
      avisar('No se pudo copiar automáticamente.', 'alerta');
    }
  };

  return (
    <button type="button" className={`codigo-copiable ${copiado ? 'copiado' : ''}`} onClick={() => void copiar()}
      title="Copiar código" aria-label={`Copiar código ${codigo}`}>
      <span>{codigo}</span>
      <Icono nombre={copiado ? 'check' : 'copiar'} tamano={13} />
    </button>
  );
}
