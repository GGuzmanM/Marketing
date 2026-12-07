import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Usuario } from './api';

interface EstadoSesion {
  usuario: Usuario | null;
  cargando: boolean;
  ingresar: (usuario: string, contrasena: string) => Promise<Usuario>;
  salir: () => Promise<void>;
  recargar: () => Promise<void>;
  puede: (...permisos: string[]) => boolean;
}

const Contexto = createContext<EstadoSesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    try {
      setUsuario((await api.get<{ usuario: Usuario }>('/auth/yo')).usuario);
    } catch {
      setUsuario(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { recargar(); }, [recargar]);

  const ingresar = async (u: string, c: string) => {
    const r = await api.post<{ usuario: Usuario }>('/auth/login', { usuario: u, contrasena: c });
    setUsuario(r.usuario);
    return r.usuario;
  };

  const salir = async () => {
    await api.post('/auth/logout').catch(() => {});
    setUsuario(null);
  };

  const puede = (...permisos: string[]) => !!usuario && permisos.some(p => usuario.permisos.includes(p));

  return (
    <Contexto.Provider value={{ usuario, cargando, ingresar, salir, recargar, puede }}>
      {children}
    </Contexto.Provider>
  );
}

export function useSesion() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useSesion debe usarse dentro de ProveedorSesion');
  return c;
}
