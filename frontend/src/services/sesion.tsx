import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, invalidarCacheApi, registrarAlExpirarSesion, type ResumenTrabajos, type Usuario } from './api';

interface EstadoSesion {
  usuario: Usuario | null;
  cargando: boolean;
  sesionExpirada: boolean;
  resumenTrabajos: ResumenTrabajos | null;
  ingresar: (usuario: string, contrasena: string) => Promise<Usuario>;
  salir: () => Promise<void>;
  recargar: () => Promise<void>;
  refrescarResumen: () => Promise<void>;
  puede: (...permisos: string[]) => boolean;
}

const Contexto = createContext<EstadoSesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [resumenTrabajos, setResumenTrabajos] = useState<ResumenTrabajos | null>(null);
  const ultimoResumen = useRef(0);

  const recargar = useCallback(async () => {
    try {
      const r = await api.get<{ usuario: Usuario }>('/auth/yo');
      setUsuario(r.usuario);
      setSesionExpirada(false);
    } catch {
      setUsuario(null);
      setResumenTrabajos(null);
    } finally {
      setCargando(false);
    }
  }, []);

  const veTrabajos = !!usuario && !usuario.debe_cambiar_contrasena && usuario.permisos.includes('trabajo.ver');

  const refrescarResumen = useCallback(async () => {
    if (!veTrabajos) { setResumenTrabajos(null); return; }
    ultimoResumen.current = Date.now();
    try {
      setResumenTrabajos(await api.get<ResumenTrabajos>('/trabajos/resumen'));
    } catch { /* silencioso: el resumen se reintenta al volver a enfocar */ }
  }, [veTrabajos]);

  useEffect(() => { void recargar(); }, [recargar]);

  useEffect(() => {
    registrarAlExpirarSesion(() => {
      invalidarCacheApi();
      setUsuario(prev => {
        if (prev) setSesionExpirada(true);
        return null;
      });
      setResumenTrabajos(null);
    });
    return () => registrarAlExpirarSesion(null);
  }, []);

  useEffect(() => {
    if (!veTrabajos) { setResumenTrabajos(null); return; }
    void refrescarResumen();
    const alVolver = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimoResumen.current > 30_000) {
        void refrescarResumen();
      }
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [veTrabajos, refrescarResumen]);

  const ingresar = useCallback(async (u: string, c: string) => {
    const r = await api.post<{ usuario: Usuario }>('/auth/login', { usuario: u, contrasena: c });
    invalidarCacheApi();
    setSesionExpirada(false);
    setUsuario(r.usuario);
    return r.usuario;
  }, []);

  const salir = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    invalidarCacheApi();
    setSesionExpirada(false);
    setUsuario(null);
    setResumenTrabajos(null);
  }, []);

  const puede = useCallback((...permisos: string[]) => !!usuario && permisos.some(p => usuario.permisos.includes(p)), [usuario]);

  const valor = useMemo(() => ({
    usuario, cargando, sesionExpirada, resumenTrabajos, ingresar, salir, recargar, refrescarResumen, puede,
  }), [usuario, cargando, sesionExpirada, resumenTrabajos, ingresar, salir, recargar, refrescarResumen, puede]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useSesion debe usarse dentro de ProveedorSesion');
  return c;
}
