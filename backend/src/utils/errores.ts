/** Error con mensaje para el usuario y código HTTP. */
export class ErrorApp extends Error {
  constructor(public status: number, mensaje: string, public codigo = 'error') {
    super(mensaje);
    this.name = 'ErrorApp';
  }
}

export const noAutorizado = (m = 'Debe iniciar sesión.') => new ErrorApp(401, m, 'sin_sesion');
export const prohibido = (m = 'No tiene permiso para esta acción.') => new ErrorApp(403, m, 'sin_permiso');
export const noEncontrado = (m = 'No se encontró lo solicitado.') => new ErrorApp(404, m, 'no_encontrado');
export const invalido = (m: string) => new ErrorApp(400, m, 'datos_invalidos');
