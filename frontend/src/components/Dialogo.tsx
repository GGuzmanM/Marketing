import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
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

/** Diálogos del propio sistema con gestión segura de promesas, trampa de foco y accesibilidad. */
export function ProveedorDialogo({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<Opciones | null>(null);
  const [valor, setValor] = useState('');
  const resolverRef = useRef<((valor: string | null) => void) | null>(null);
  const dialogoRef = useRef<HTMLFormElement>(null);

  const abrir = useCallback((o: Opciones) => new Promise<string | null>(resolver => {
    // Si ya había un diálogo abierto, se cierra limpiamente su promesa anterior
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

  useEffect(() => {
    if (!pedido) return;
    const anterior = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(null); return; }
      if (e.key === 'Tab' && dialogoRef.current) {
        const enfocables = [...dialogoRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        )];
        if (!enfocables.length) return;
        const primero = enfocables[0];
        const ultimo = enfocables[enfocables.length - 1];
        if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
      }
    };
    window.addEventListener('keydown', tecla);
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = '';
      anterior?.focus?.();
    };
  }, [pedido, cerrar]);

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
        <div className="velo" onMouseDown={e => { if (e.target === e.currentTarget) cerrar(null); }}>
          <form ref={dialogoRef} className="dialogo entrar" role="dialog" aria-modal="true" aria-label={pedido.titulo} onSubmit={enviar}>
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
