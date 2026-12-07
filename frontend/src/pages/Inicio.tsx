import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ResumenTrabajos, type TicketResumen } from '../services/api';
import { useSesion } from '../services/sesion';
import { ESTADOS, verFechaHora } from '../services/formato';
import { Avatar, Esqueleto, EstadoEtiqueta, Numero, Vacio } from '../components/Campo';
import { Icono, type NombreIcono } from '../components/Icono';
import { Personaje } from '../components/Personaje';
import { Prioridad } from './Solicitudes';

const ABIERTAS = 'nuevo,por_aprobar,requiere_info,aprobado,en_produccion,por_validar';
const POR_APROBAR = ['nuevo', 'por_aprobar', 'requiere_info'];

const saludo = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
};

/** Pantalla de inicio: lo pendiente primero. Crece con cada módulo. */
export function Inicio() {
  const { usuario, puede } = useSesion();
  const ve = puede('ticket.ver');
  const [abiertas, setAbiertas] = useState<TicketResumen[] | null>(null);
  const [mias, setMias] = useState<TicketResumen[] | null>(null);
  const veTrabajos = puede('trabajo.ver');
  const [trabajos, setTrabajos] = useState<ResumenTrabajos | null>(null);

  useEffect(() => {
    if (veTrabajos) api.get<ResumenTrabajos>('/trabajos/resumen').then(setTrabajos).catch(() => setTrabajos(null));
  }, [veTrabajos]);

  useEffect(() => {
    if (!ve) return;
    api.get<{ tickets: TicketResumen[] }>(`/tickets?estado=${ABIERTAS}`).then(r => setAbiertas(r.tickets)).catch(() => setAbiertas([]));
    api.get<{ tickets: TicketResumen[] }>(`/tickets?estado=${ABIERTAS}&mias=1`).then(r => setMias(r.tickets)).catch(() => setMias([]));
  }, [ve]);

  const contar = (...estados: string[]) => abiertas?.filter(t => estados.includes(t.estado)).length;
  const urgentes = abiertas?.filter(t => t.prioridad === 'urgente').length ?? 0;
  // Quien aprueba ve primero lo que espera su decisión; el resto, lo que tiene asignado
  const aprueba = puede('ticket.aprobar');
  const porAprobar = abiertas?.filter(t => POR_APROBAR.includes(t.estado)) ?? null;

  // Resumen del día en la portada: solo lo que tiene algo, cada dato lleva a su lista
  const cargado = (!ve || (abiertas !== null && mias !== null)) && (!veTrabajos || trabajos !== null);
  const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);
  const resumen = [
    { cantidad: urgentes, texto: plural(urgentes, 'solicitud urgente', 'solicitudes urgentes'), tono: 'rojo', a: '/solicitudes?vista=tablero' },
    { cantidad: trabajos?.porCorregir ?? 0, texto: plural(trabajos?.porCorregir ?? 0, 'trabajo por corregir', 'trabajos por corregir'), tono: 'ambar', a: '/trabajos?vista=tablero' },
    { cantidad: trabajos?.mios ?? 0, texto: plural(trabajos?.mios ?? 0, 'trabajo en el que participa', 'trabajos en los que participa'), tono: 'violeta', a: '/trabajos?vista=tablero&mias=1' },
    { cantidad: mias?.length ?? 0, texto: plural(mias?.length ?? 0, 'solicitud asignada', 'solicitudes asignadas'), tono: 'azul', a: '/solicitudes?vista=tablero&mias=1' },
  ].filter(r => r.cantidad > 0);

  return (
    <div className="pagina">
      <section className="portada portada-con-personaje">
        <Personaje quien="pietro" alto={150} className="portada-personaje" />
        <div className="portada-persona">
          <Avatar nombre={`${usuario?.nombres ?? ''} ${usuario?.apellidos ?? ''}`} grande />
          <div style={{ minWidth: 0 }}>
            <p className="portada-fecha">{new Intl.DateTimeFormat('es-PE', { dateStyle: 'full' }).format(new Date())}</p>
            <h1>{saludo()}, {usuario?.nombres}</h1>
            {cargado && (
              <p className="portada-frase">{resumen.length ? 'Esto es lo que tiene por delante:' : 'Todo al día por ahora. Buen momento para adelantar trabajo.'}</p>
            )}
            {resumen.length > 0 && (
              <div className="portada-resumen">
                {resumen.map(r => (
                  <Link key={r.texto} to={r.a} className={`pastilla tono-${r.tono}`}><strong>{r.cantidad}</strong>{r.texto}</Link>
                ))}
              </div>
            )}
          </div>
        </div>
        {ve && (
          <div className="botonera">
            {puede('trabajo.crear') && <Link to="/trabajos/nuevo" className="boton boton-secundario"><Icono nombre="mas" />Nuevo trabajo</Link>}
            {puede('ticket.registrar') && <Link to="/solicitudes/registrar" className="boton"><Icono nombre="mas" />Registrar pedido</Link>}
          </div>
        )}
      </section>

      {!!trabajos?.porDecidir && (
        <Link to="/aprobaciones" className="llamado">
          <span className="punto punto-ambar"><Icono nombre="aprobar" tamano={18} /></span>
          <span><strong>{trabajos.porDecidir === 1 ? 'Una pieza espera su decisión' : `${trabajos.porDecidir} piezas esperan su decisión`}</strong>
            <span className="tenue" style={{ display: 'block', fontSize: '.86rem' }}>Revise y apruebe desde aquí, también en el celular.</span></span>
          <span className="boton boton-chico">Revisar</span>
        </Link>
      )}

      {veTrabajos && (
        <>
          <h2 className="rotulo tono-violeta">Producción</h2>
          <div className="datos-clave">
            <DatoClave titulo="Trabajos en curso" numero={trabajos?.enCurso} icono="trabajos" color="violeta"
              nota="Por empezar o en producción" a="/trabajos?vista=tablero" />
            <DatoClave titulo="En revisión" numero={trabajos?.enRevision} icono="aprobar" color="ambar"
              nota="Esperan una decisión" a="/trabajos?vista=lista&ver=revision" />
            <DatoClave titulo="Por corregir" numero={trabajos?.porCorregir} icono="editar" color="turquesa"
              nota="Volvieron con observaciones" a="/trabajos?vista=tablero" />
            <DatoClave titulo="Mis trabajos" numero={trabajos?.mios} icono="usuario" color="azul"
              nota="Abiertos en los que participo" a="/trabajos?vista=tablero&mias=1" />
          </div>
        </>
      )}

      {ve && (
        <>
          {veTrabajos && <h2 className="rotulo tono-ambar">Solicitudes</h2>}
          <div className="datos-clave">
            <DatoClave titulo="Por aprobar" numero={contar(...POR_APROBAR)} icono="reloj" color="ambar"
              nota="Esperan decisión" a="/solicitudes?vista=lista&ver=pendientes" />
            <DatoClave titulo="En producción" numero={contar('aprobado', 'en_produccion')} icono="produccion" color="violeta"
              nota="Aprobadas o en trabajo" a="/solicitudes?vista=tablero" />
            <DatoClave titulo="Por validar" numero={contar('por_validar')} icono="check" color="turquesa"
              nota="Esperan al solicitante" a="/solicitudes?vista=tablero" />
            <DatoClave titulo="Asignadas a mí" numero={mias?.length} icono="usuario" color="azul"
              nota="Abiertas a su nombre" a="/solicitudes?vista=tablero&mias=1" />
          </div>

          <div className="columnas">
            <ListaSolicitudes
              titulo={aprueba ? 'Esperan su aprobación' : 'Por aprobar'}
              tickets={porAprobar} verTodas="/solicitudes?vista=lista&ver=pendientes"
              vacio="No hay solicitudes esperando aprobación." />
            <ListaSolicitudes
              titulo="Asignadas a mí" tickets={mias} verTodas="/solicitudes?vista=tablero&mias=1"
              vacio="No tiene solicitudes asignadas." />
          </div>
        </>
      )}

      {!ve && !veTrabajos && (
        <section className="tarjeta">
          <Vacio titulo="Aún no hay módulos para su rol" icono={<Icono nombre="inicio" tamano={40} />}>
            Las opciones aparecerán aquí a medida que se habiliten.
          </Vacio>
        </section>
      )}
    </div>
  );
}

function DatoClave({ titulo, numero, nota, icono, color, a }: {
  titulo: string; numero: number | undefined; nota: string; icono: NombreIcono; color: string; a: string;
}) {
  return (
    <Link to={a} className={`dato-clave tono-${color}`}>
      <span className="dato-clave-cabecera">{titulo}<span className="punto"><Icono nombre={icono} tamano={17} /></span></span>
      <span className="dato-clave-numero"><Numero valor={numero} /></span>
      <span className="dato-clave-nota">{nota}</span>
    </Link>
  );
}

function ListaSolicitudes({ titulo, tickets, verTodas, vacio }: {
  titulo: string; tickets: TicketResumen[] | null; verTodas: string; vacio: string;
}) {
  return (
    <section className="tarjeta">
      <div className="titulo-seccion" style={{ marginBottom: '.5rem' }}>
        <h2>{titulo}{!!tickets?.length && <span className="tenue"> · {tickets.length}</span>}</h2>
        <Link to={verTodas}>Ver todas</Link>
      </div>
      {tickets === null && <Esqueleto />}
      {tickets?.length === 0 && <Vacio alDia titulo="Todo al día" icono={<Icono nombre="check" tamano={36} />}>{vacio}</Vacio>}
      {!!tickets?.length && (
        <ul className="lista">
          {tickets.slice(0, 6).map(t => (
            <li key={t.id}>
              <Link to={`/solicitudes/${t.codigo}`} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                <span style={{ minWidth: 0 }}>
                  <span className="lista-titulo" style={{ display: 'block', fontWeight: 600 }}>{t.titulo}</span>
                  <span className="tenue" style={{ fontSize: '.82rem' }}>{t.codigo} · {t.area} · {verFechaHora(t.creado_en)}</span>
                </span>
                <span className="botonera" style={{ flexWrap: 'nowrap' }}>
                  <Prioridad valor={t.prioridad} />
                  <EstadoEtiqueta estado={t.estado} texto={ESTADOS[t.estado] ?? t.estado} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
