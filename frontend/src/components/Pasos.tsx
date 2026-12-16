/** Barra de avance de una solicitud: dónde está y qué falta. */
const PASOS = ['Recibida', 'Aprobación', 'Producción', 'Validación', 'Cerrada'];

/** Paso en curso según el estado (5 = todo terminado). */
const ACTUAL: Record<string, number> = {
  nuevo: 1, por_aprobar: 1, requiere_info: 1, aprobado: 2, en_produccion: 2, por_validar: 3, cerrado: 5,
};
const DETENIDA: Record<string, string> = {
  rechazado: 'La solicitud fue rechazada.', duplicado: 'Se marcó como duplicada de otra solicitud.', cancelado: 'La solicitud fue cancelada.',
};

export function Pasos({ estado }: { estado: string }) {
  const detenida = DETENIDA[estado];
  const actual = ACTUAL[estado] ?? 0;
  const enPausaInfo = estado === 'requiere_info';
  return (
    <div>
      <ol className={`pasos ${detenida ? 'pasos-detenido' : ''}`} aria-label="Avance de la solicitud">
        {PASOS.map((p, i) => {
          const clase = detenida ? ''
            : i < actual ? 'paso-hecho'
            : i === actual ? (enPausaInfo ? 'paso-alerta' : 'paso-actual') : '';
          return (
            <li key={p} className={`paso ${clase}`} aria-current={!detenida && i === actual ? 'step' : undefined}>
              {p}
            </li>
          );
        })}
      </ol>
      {detenida && <p className="tenue" style={{ margin: '.75rem 0 0', textAlign: 'center' }}>{detenida}</p>}
      {enPausaInfo && <p className="plazo-pista plazo-ambar" style={{ margin: '.65rem 0 0', textAlign: 'center' }}>En pausa: esperando información adicional del solicitante</p>}
    </div>
  );
}
