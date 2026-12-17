-- =====================================================================
-- 001 - Clave para que el solicitante valide la entrega desde su enlace
-- El código TK es correlativo (fácil de adivinar): para consultar basta el
-- código, pero para dar conformidad se pide además una clave que solo recibe
-- quien envió la solicitud. Se guarda solo su huella SHA-256.
-- =====================================================================
alter table tic.ticket add column if not exists clave_validacion_hash text;
comment on column tic.ticket.clave_validacion_hash is
  'SHA-256 de la clave entregada al solicitante para validar la entrega desde la página del código (la clave nunca se guarda)';
