import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icono } from './Icono';

interface Estado { error: Error | null }

/** Atrapa errores inesperados de renderizado para evitar pantallas en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, Estado> {
  state: Estado = { error: null };

  static getDerivedStateFromError(error: Error): Estado {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[UI] Error no controlado:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="centrado">
        <div className="tarjeta tarjeta-angosta entrar" style={{ maxWidth: 460, textAlign: 'center' }}>
          <span className="punto punto-rojo" style={{ width: 48, height: 48, borderRadius: '50%', margin: '0 auto' }}>
            <Icono nombre="alerta" tamano={24} />
          </span>
          <h1>Algo salió mal en esta pantalla</h1>
          <p className="tenue">
            Ocurrió un error inesperado al mostrar los datos. Puede reintentar o volver al inicio sin perder su sesión.
          </p>
          <div className="acciones" style={{ justifyContent: 'center' }}>
            <button type="button" className="boton" onClick={() => this.setState({ error: null })}>
              Reintentar
            </button>
            <button type="button" className="boton boton-secundario" onClick={() => { this.setState({ error: null }); window.location.assign('/'); }}>
              Ir al inicio
            </button>
          </div>
        </div>
      </div>
    );
  }
}
