import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type OpcionesTrabajo } from '../services/api';
import { Esqueleto } from '../components/Campo';
import { Icono } from '../components/Icono';

const TIPOS: Record<string, string> = { produccion: 'Producción', registro: 'Registro', publicacion: 'Publicación o entrega' };

/** Los flujos configurados: qué etapas tiene cada uno y quién aprueba en cada nivel (consulta). */
export function Flujos() {
  const [opciones, setOpciones] = useState<OpcionesTrabajo | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<OpcionesTrabajo>('/trabajos/opciones').then(setOpciones).catch(e => setError(e.message));
  }, []);

  return (
    <div className="pagina">
      <Link to="/trabajos" className="volver"><Icono nombre="atras" tamano={16} />Trabajos</Link>
      <div>
        <h1>Flujos de trabajo</h1>
        <p className="tenue" style={{ margin: 0 }}>Las etapas que sigue cada tipo de trabajo y quién aprueba en cada una. Los cambios los aplica TI por ahora.</p>
      </div>
      {error && <p className="aviso aviso-error">{error}</p>}
      {!opciones && !error && <div className="tarjeta"><Esqueleto lineas={6} /></div>}
      {opciones?.plantillas.map(p => (
        <section key={p.id} className="tarjeta entrar">
          <div className="titulo-seccion" style={{ marginBottom: '.6rem' }}>
            <div>
              <h2 style={{ margin: 0 }}>{p.nombre}</h2>
              <span className="tenue" style={{ fontSize: '.86rem' }}>{p.area}{p.descripcion ? ` · ${p.descripcion}` : ''}</span>
            </div>
            <span className="codigo">{p.codigo}</span>
          </div>
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead><tr><th>#</th><th>Etapa</th><th>Tipo</th><th>Aprobación</th></tr></thead>
              <tbody>
                {p.etapas.map(e => (
                  <tr key={e.id}>
                    <td>{e.orden}</td>
                    <td><strong>{e.nombre}</strong>{e.opcional && <span className="chip chip-gris" style={{ marginLeft: '.4rem' }}>Opcional</span>}</td>
                    <td>{TIPOS[e.tipo] ?? e.tipo}</td>
                    <td>
                      {e.niveles.length === 0 && <span className="tenue">Sin aprobación: avanza al terminarla</span>}
                      {e.niveles.map(n => (
                        <div key={n.id}>
                          <strong>{n.nivel}. {n.nombre}</strong>{' — '}
                          {n.tipo_aprobador === 'solicitante' ? 'El solicitante' : n.rol_nombre}
                          {n.rol_alterno_nombre ? ` (o ${n.rol_alterno_nombre})` : ''}
                          <span className="tenue">
                            {n.permite_registro_tercero ? ' · el equipo puede registrar su decisión' : ' · decide en el sistema'}
                            {n.permite_autoaprobacion ? ' · puede aprobar lo propio' : ''}
                          </span>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
