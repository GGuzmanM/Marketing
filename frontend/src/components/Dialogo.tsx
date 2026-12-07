import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';

interface Opciones {
  titulo: string;
  texto?: string;
  aceptar?: string;
  peligro?: boolean;
  /** Si se indica, el diálogo pide un texto (por ejemplo, un motivo). */
  campo?: { etiqueta: string; obligatorio?: boolean };
}
interface Pedido extends Opciones { resolver: (valor: string | null) => void }

interface Api {
  /** Pregunta sí/no. */
  confirmar: (o: Opciones) => Promise<boolean>;
  /** Pide un texto; devuelve null si la persona cancela. */
  pedirTexto: (o: Opciones & { campo: NonNullable<Opciones['campo']> }) => Promise<string | null>;
}

const Contexto = createContext<Api | null>(null);

/** Diálogos del propio sistema (en lugar de las ventanas del navegador). */
export function ProveedorDialogo({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [valor, setValor] = useState('');

  const abrir = useCallback((o: Opciones) => new Promise<string | null>(resolver => {
    setValor('');
    setPedido({ ...o, resolver });
  }), []);
  const cerrar = useCallback((resultado: string | null) => {
    setPedido(p => { p?.resolver(resultado); return null; });
  }, []);

  useEffect(() => {
    if (!pedido) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(null); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [pedido, cerrar]);

  const api: Api = {
    confirmar: async o => (await abrir(o)) !== null,
    pedirTexto: o => abrir(o),
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    cerrar(valor.trim());
  };

  return (
    <Contexto.Provider value={api}>
      {children}
      {pedido && (
        <div className="velo" onMouseDown={e => { if (e.target === e.currentTarget) cerrar(null); }}>
          <form className="dialogo entrar" role="dialog" aria-modal="true" aria-label={pedido.titulo} onSubmit={enviar}>
            <h2>{pedido.titulo}</h2>
            {pedido.texto && <p>{pedido.texto}</p>}
            {pedido.campo && (
              <label className="campo">
                <span className="campo-etiqueta">
                  {pedido.campo.etiqueta}{pedido.campo.obligatorio && <span className="obligatorio"> *</span>}
                </span>
                <textarea autoFocus rows={3} maxLength={500} value={valor} onChange={e => setValor(e.target.value)} />
              </label>
            )}
            <div className="acciones">
              <button type="button" className="boton boton-secundario" onClick={() => cerrar(null)}>Volver</button>
              <button className={`boton ${pedido.peligro ? 'boton-peligro' : ''}`} autoFocus={!pedido.campo}
                disabled={!!pedido.campo?.obligatorio && valor.trim().length < 3}>
                {pedido.aceptar ?? 'Aceptar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </Contexto.Provider>
  );
}

export function useDialogo() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useDialogo debe usarse dentro de ProveedorDialogo');
  return c;
}
