import type { CampoPieza } from '../../services/api';
import { Campo } from '../Campo';

/** Campos propios del tipo de pieza (medidas, duración, formato…). Se definen en los parámetros del sistema. */
export function CamposPieza({ campos, valores, alCambiar }: {
  campos: CampoPieza[]; valores: Record<string, string>; alCambiar: (v: Record<string, string>) => void;
}) {
  const poner = (clave: string) => (e: { target: { value: string } }) => alCambiar({ ...valores, [clave]: e.target.value });
  return (
    <>
      {campos.map(c => (
        <Campo key={c.clave} etiqueta={c.etiqueta} ayuda={c.ayuda}>
          {c.tipo === 'opcion' ? (
            <select value={valores[c.clave] ?? ''} onChange={poner(c.clave)}>
              <option value="">Sin definir</option>
              {c.opciones?.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <input value={valores[c.clave] ?? ''} onChange={poner(c.clave)} maxLength={200} inputMode={c.tipo === 'numero' ? 'decimal' : undefined} />
          )}
        </Campo>
      ))}
    </>
  );
}
