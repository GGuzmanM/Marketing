import { Avatar } from '../Campo';

/**
 * Quiénes hacen el trabajo junto al responsable. Un trabajo puede ser de una sola
 * persona o de varias: quien se marca aquí lo ve en "Mis trabajos" y puede avanzarlo.
 */
export function SelectorEquipo({ personas, responsableId, elegidos, alCambiar }: {
  personas: { id: number; nombre: string; area: string }[];
  responsableId: string;
  elegidos: number[];
  alCambiar: (ids: number[]) => void;
}) {
  const otros = personas.filter(p => String(p.id) !== responsableId);
  const alternar = (id: number) => alCambiar(elegidos.includes(id) ? elegidos.filter(x => x !== id) : [...elegidos, id]);
  const marcados = elegidos.filter(id => otros.some(p => p.id === id)).length;

  return (
    <div className="campo">
      <span className="campo-etiqueta">
        También participan <span className="tenue" style={{ fontWeight: 400 }}>· {marcados ? `${marcados + 1} personas en el equipo` : 'opcional'}</span>
      </span>
      <div className="chips" role="group" aria-label="También participan">
        {otros.map(p => (
          <label key={p.id} className="opcion opcion-persona">
            <input type="checkbox" checked={elegidos.includes(p.id)} onChange={() => alternar(p.id)} />
            <Avatar nombre={p.nombre} chico />
            <span>{p.nombre}</span>
          </label>
        ))}
        {!otros.length && <span className="tenue">No hay más personas de Marketing registradas.</span>}
      </div>
      <span className="campo-ayuda">Si lo hacen entre varios, márquelos: les aparecerá en "Mis trabajos" y podrán avanzar las etapas.</span>
    </div>
  );
}
