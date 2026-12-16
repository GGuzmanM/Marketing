import { useCallback, useEffect, useState } from 'react';
import { api, mensajeDe, type EstadoAlmacen } from '../services/api';
import { verFechaHora } from '../services/formato';
import { verTamano } from '../services/subidas';
import { Esqueleto } from '../components/Campo';
import { Icono } from '../components/Icono';
import { Cabecera } from '../components/Cabecera';
import { CopiarRuta } from '../components/Archivos';

/** Nombre del equipo de la NAS dentro de una ruta de red (\\servidor\carpeta). */
const servidorDe = (ruta: string) => /^[\\/]{2}([^\\/]+)/.exec(ruta)?.[1] ?? null;

/**
 * Estado del almacenamiento (TI): dónde guarda el sistema los archivos y si puede escribir ahí.
 * El usuario y la contraseña de la NAS no se guardan en el sistema: viven en el Windows del servidor.
 */
export function Almacenamiento() {
  const [estado, setEstado] = useState<EstadoAlmacen | null>(null);
  const [error, setError] = useState('');
  const [probando, setProbando] = useState(false);

  const probar = useCallback(async (forzar: boolean) => {
    setProbando(true);
    setError('');
    try {
      setEstado(await api.get<EstadoAlmacen>(`/archivos/almacen${forzar ? '?probar=1' : ''}`));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setProbando(false);
    }
  }, []);
  useEffect(() => { void probar(false); }, [probar]);

  const servidor = estado ? servidorDe(estado.rutaServidor) : null;
  const usado = estado?.libreBytes != null && estado.totalBytes
    ? Math.min(100, Math.max(0, Math.round(100 - (estado.libreBytes / estado.totalBytes) * 100)))
    : null;

  return (
    <div className="pagina entrar">
      <Cabecera icono="disco" titulo="Archivos en la NAS" acciones={
        <button type="button" className="boton boton-secundario" onClick={() => probar(true)} disabled={probando}>
          <Icono nombre="disco" tamano={17} />{probando ? 'Probando…' : 'Probar ahora'}
        </button>
      }>
        Dónde guarda el sistema lo que el equipo sube y si puede escribir ahí.
      </Cabecera>

      {error && <p className="aviso aviso-error">{error}</p>}
      {!estado && !error && <div className="tarjeta"><Esqueleto lineas={4} /></div>}

      {estado && (
        <>
          <section className="tarjeta">
            <div className="estado-almacen">
              <span className={`punto ${estado.disponible ? 'punto-verde' : 'punto-rojo'}`}><Icono nombre={estado.disponible ? 'check' : 'x'} tamano={22} /></span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h2 style={{ margin: 0 }}>{estado.disponible ? 'El sistema puede guardar archivos' : 'El sistema no puede guardar archivos'}</h2>
                <p className="tenue" style={{ margin: '.15rem 0 0' }}>
                  {estado.disponible
                    ? 'Se creó y se borró un archivo de prueba sin problemas.'
                    : estado.motivo ?? 'No se pudo escribir en la carpeta.'}
                  {' '}Revisado: {verFechaHora(estado.revisadoEn)}
                </p>
              </div>
            </div>
            {!estado.enNas && (
              <p className="aviso aviso-alerta" style={{ marginTop: '.9rem' }}>
                Todavía no está apuntando a la NAS: los archivos se guardan en una carpeta de este equipo (sirve para probar).
                Para usar la NAS, ponga <code>ARCHIVOS_DIR</code> en el archivo <code>.env</code> y reinicie el sistema.
              </p>
            )}
            <dl className="datos" style={{ marginTop: '1rem' }}>
              <dt>Carpeta</dt><dd className="personas"><CopiarRuta ruta={estado.rutaServidor} /></dd>
              {estado.rutaEquipo !== estado.rutaServidor && (<><dt>Como la ve el equipo</dt><dd className="personas"><CopiarRuta ruta={estado.rutaEquipo} /></dd></>)}
              {estado.libreBytes != null && (
                <>
                  <dt>{servidor ? 'Espacio de la NAS' : 'Espacio del disco'}</dt>
                  <dd>
                    <strong>{verTamano(estado.libreBytes)} libres</strong>{estado.totalBytes ? ` de ${verTamano(estado.totalBytes)}` : ''}
                    {usado != null && estado.totalBytes != null && (
                      <>
                        <div className="barra" style={{ marginTop: '.35rem', maxWidth: 320 }} role="img" aria-label={`${usado}% ocupado`}>
                          <span style={{ width: `${usado}%`, background: usado >= 90 ? 'var(--rojo)' : usado >= 75 ? 'var(--ambar)' : undefined }} />
                        </div>
                        <p className="tenue" style={{ margin: '.35rem 0 0', fontSize: '.85rem' }}>
                          La barra muestra lo ocupado: {verTamano(estado.totalBytes - estado.libreBytes)} ({usado} %).
                          Es el espacio de todo el volumen donde está la carpeta, con lo que ya había; no solo lo que sube el sistema.
                        </p>
                      </>
                    )}
                  </dd>
                </>
              )}
              {estado.codigoError && (<><dt>Código del error</dt><dd><code>{estado.codigoError}</code></dd></>)}
            </dl>
          </section>

          <section className="tarjeta">
            <h2>Cómo se conecta con la NAS</h2>
            <p>
              Nadie del equipo necesita la clave de la NAS: cada persona arrastra su archivo en el navegador y es el <strong>servidor</strong> quien
              lo guarda. Por eso el usuario y la contraseña de la NAS se configuran una sola vez, en el Windows del equipo donde corre el sistema.
            </p>
            <ol className="pasos-nas">
              <li>En el servidor, con la misma cuenta de Windows que ejecuta el sistema: si la carpeta de la NAS ya abre sin pedir clave, este paso no hace falta. Si la pide, guarde la credencial:
                {' '}<code>cmdkey /add:{servidor ?? '192.168.0.100'} /user:USUARIO_DE_LA_NAS /pass</code>. Windows pide la contraseña y la guarda él; el sistema nunca la ve.</li>
              <li>Compruebe que abre la carpeta desde el Explorador de Windows y que puede crear un archivo dentro.</li>
              <li>En el archivo <code>.env</code> ponga <code>ARCHIVOS_DIR</code> con la carpeta de la NAS (por ejemplo <code>\\192.168.0.100\mktg\Sistema</code>) y reinicie el sistema.</li>
              <li>Pulse <strong>Probar ahora</strong> en esta pantalla, o ejecute <code>npm run nas:probar</code> en la carpeta del sistema.</li>
            </ol>
          </section>
        </>
      )}
    </div>
  );
}
