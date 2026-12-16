import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, esAborto, type OpcionesTrabajo } from '../services/api';
import { Esqueleto, Vacio } from '../components/Campo';
import { Icono, type NombreIcono } from '../components/Icono';
import { Cabecera, contar } from '../components/Cabecera';

const TIPOS: Record<string, { texto: string; icono: NombreIcono; tono: string }> = {
  produccion: { texto: 'Producción', icono: 'produccion', tono: 'violeta' },
  registro: { texto: 'Registro', icono: 'guion', tono: 'azul' },
  publicacion: { texto: 'Publicación o entrega', icono: 'subir', tono: 'verde' },
};

/** Los flujos configurados: qué etapas tiene cada uno y quién aprueba en cada nivel (consulta). */
export function Flujos() {
  const [opciones, setOpciones] = useState<OpcionesTrabajo | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    api.getCacheado<OpcionesTrabajo>('/trabajos/opciones', 120_000, ctrl.signal)
      .then(setOpciones)
      .catch(e => { if (!esAborto(e)) setError(e.message); });
    return () => ctrl.abort();
  }, []);

  return (
    <div className="pagina">
      <Link to="/trabajos" className="volver"><Icono nombre="atras" tamano={16} />Trabajos</Link>
      <Cabecera icono="flujo" titulo="Flujos de trabajo">
        Las etapas que sigue cada tipo de trabajo y quién aprueba en cada una. Los cambios los aplica TI por ahora.
      </Cabecera>
      {error && <p className="aviso aviso-error">{error}</p>}
      {!opciones && !error && <div className="tarjeta"><Esqueleto lineas={6} /></div>}
      {opciones && opciones.plantillas.length === 0 && (
        <div className="tarjeta">
          <Vacio personaje="tono" titulo="Aún no hay flujos configurados" icono={<Icono nombre="flujo" tamano={40} />}>
            TI configurará las plantillas de etapas y niveles de aprobación para el equipo.
          </Vacio>
        </div>
      )}
      <div className="flujos">
        {opciones?.plantillas.map(p => {
          const conAprobacion = p.etapas.filter(e => e.niveles.length > 0).length;
          return (
            <section key={p.id} className="tarjeta flujo entrar">
              <div className="flujo-cabecera">
                <div>
                  <h2>{p.nombre}</h2>
                  {p.descripcion && <p className="tenue">{p.descripcion}</p>}
                </div>
                <span className="codigo">{p.codigo}</span>
              </div>
              <div className="chips">
                {p.area && <span className="chip">{p.area}</span>}
                <span className="chip chip-gris">{contar(p.etapas.length, 'etapa', 'etapas')}</span>
                <span className="chip chip-gris">{conAprobacion ? `${conAprobacion} con aprobación` : 'Sin aprobaciones'}</span>
              </div>
              <ol className="flujo-etapas">
                {p.etapas.map(e => {
                  const tipo = TIPOS[e.tipo] ?? { texto: e.tipo, icono: 'lista' as NombreIcono, tono: 'azul' };
                  return (
                    <li key={e.id} className={`flujo-etapa tono-${tipo.tono}`}>
                      <span className="flujo-numero">{e.orden}</span>
                      <div className="flujo-cuerpo">
                        <div className="flujo-titulo">
                          <strong>{e.nombre}</strong>
                          <span className="flujo-tipo"><Icono nombre={tipo.icono} tamano={13} />{tipo.texto}</span>
                          {e.opcional && <span className="chip chip-gris">Opcional</span>}
                        </div>
                        {e.niveles.length === 0 ? (
                          <p className="flujo-nota">Sin aprobación: avanza al terminarla.</p>
                        ) : (
                          <ul className="flujo-niveles">
                            {e.niveles.map(n => (
                              <li key={n.id}>
                                <Icono nombre="aprobar" tamano={15} />
                                <div>
                                  <span><strong>{n.nombre}</strong>{' · '}
                                    {n.tipo_aprobador === 'solicitante' ? 'El solicitante' : n.rol_nombre}
                                    {n.rol_alterno_nombre ? ` (o ${n.rol_alterno_nombre})` : ''}
                                  </span>
                                  <span className="flujo-nota">
                                    {n.permite_registro_tercero ? 'El equipo puede registrar su decisión' : 'Decide en el sistema'}
                                    {n.permite_autoaprobacion ? ' · puede aprobar lo propio' : ''}
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
