import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useCapaModal } from '../services/capas';
import { Icono } from './Icono';

interface Opciones {
  titulo: string;
  texto?: string;
  aceptar?: string;
  peligro?: boolean;
  /** Si se indica, el diálogo pide un texto (por ejemplo, un motivo). */
  campo?: { etiqueta: string; obligatorio?: boolean };
}

interface Api {
  /** Pregunta sí/no. */
  confirmar: (o: Opciones) => Promise<boolean>;
  /** Pide un texto; devuelve null si la persona cancela. */
  pedirTexto: (o: Opciones & { campo: NonNullable<Opciones['campo']> }) => Promise<string | null>;
}

const Contexto = createContext<Api | null>(null);

/** Diálogos del propio sistema con gestión segura de promesas, pila de capas y accesibilidad. */
export function ProveedorDialogo({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [pedido, setPedido] = useState<Opciones | null>(null);
  const [valor, setValor] = useState('');
  const resolverRef = useRef<((valor: string | null) => void) | null>(null);
  const dialogoRef = useRef<HTMLFormElement>(null);

  const abrir = useCallback((o: Opciones) => new Promise<string | null>(resolver => {
    if (resolverRef.current) resolverRef.current(null);
    resolverRef.current = resolver;
    setValor('');
    setPedido(o);
  }), []);

  const cerrar = useCallback((resultado: string | null) => {
    const resolver = resolverRef.current;
    resolverRef.current = null;
    setPedido(null);
    resolver?.(resultado);
  }, []);

  // Si cambia la ruta (ej. botón Atrás), cancela cualquier diálogo abierto para no dejarlo huérfano
  useEffect(() => {
    if (resolverRef.current) cerrar(null);
  }, [pathname, cerrar]);

  useCapaModal(!!pedido, dialogoRef, () => cerrar(null), { bloqueante: true });

  const api = useMemo<Api>(() => ({
    confirmar: async o => (await abrir(o)) !== null,
    pedirTexto: o => abrir(o),
  }), [abrir]);

  const faltanCaracteres = !!pedido?.campo?.obligatorio && valor.trim().length < 3;

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (faltanCaracteres) return;
    cerrar(valor.trim());
  };

  return (
    <Contexto.Provider value={api}>
      {children}
      {pedido && createPortal(
        <div className="velo velo-dialogo" onMouseDown={e => { if (e.target === e.currentTarget) cerrar(null); }}>
          <form ref={dialogoRef} tabIndex={-1} className="dialogo entrar" role="dialog" aria-modal="true" aria-label={pedido.titulo} onSubmit={enviar}>
            <div className="dialogo-titulo">
              {pedido.peligro && <span className="punto punto-rojo" style={{ width: 32, height: 32 }}><Icono nombre="alerta" tamano={17} /></span>}
              <h2>{pedido.titulo}</h2>
            </div>
            {pedido.texto && <p>{pedido.texto}</p>}
            {pedido.campo && (
              <label className="campo">
                <span className="campo-etiqueta">
                  {pedido.campo.etiqueta}{pedido.campo.obligatorio && <span className="obligatorio"> *</span>}
                </span>
                <textarea autoFocus rows={3} maxLength={500} value={valor} onChange={e => setValor(e.target.value)} />
                {pedido.campo.obligatorio && (
                  <span className="campo-ayuda">
                    {valor.trim().length < 3 ? 'Escriba al menos 3 caracteres para continuar.' : `${valor.length}/500`}
                  </span>
                )}
              </label>
            )}
            <div className="acciones">
              <button type="button" className="boton boton-secundario" onClick={() => cerrar(null)}>Volver</button>
              <button className={`boton ${pedido.peligro ? 'boton-peligro' : ''}`} autoFocus={!pedido.campo} disabled={faltanCaracteres}>
                {pedido.aceptar ?? 'Aceptar'}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </Contexto.Provider>
  );
}

export function useDialogo() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useDialogo debe usarse dentro de ProveedorDialogo');
  return c;
}
