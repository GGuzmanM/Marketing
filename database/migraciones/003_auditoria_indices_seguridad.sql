-- =====================================================================
-- 003 - Seguridad, auditoría y rendimiento
--  1. rep.v_permisos_vigentes exige también que seg.persona esté activa
--     (desactivar a una persona corta al instante sus roles y delegaciones).
--  2. aud.fn_auditar omite clave_validacion_hash y genera registro_id
--     cuando la tabla tiene clave compuesta (sin columna id).
--  3. flujo.fn_bloquear_version_aprobada protege también la columna notas.
--  4. rep.v_carga_persona excluye trabajos ya aprobados.
--  5. Índices en columnas consultadas con frecuencia.
-- =====================================================================

create or replace view rep.v_permisos_vigentes as
select ur.usuario_id, u.persona_id, r.codigo as rol, ur.area_id, p.codigo as permiso
  from seg.usuario_rol ur
  join seg.usuario u on u.id = ur.usuario_id and u.activo
  join seg.persona pe on pe.id = u.persona_id and pe.activo
  join seg.rol r on r.id = ur.rol_id and r.activo
  join seg.rol_permiso rp on rp.rol_id = r.id
  join seg.permiso p on p.id = rp.permiso_id
 where ur.vigente_desde <= (now() at time zone 'America/Lima')::date
   and (ur.vigente_hasta is null or ur.vigente_hasta >= (now() at time zone 'America/Lima')::date);

create or replace view rep.v_carga_persona as
select p.id as persona_id,
       p.nombres || ' ' || p.apellidos as persona,
       count(*) filter (where te.estado in ('pendiente','en_curso'))  as etapas_activas,
       count(*) filter (where te.estado = 'por_corregir')             as por_corregir,
       count(*) filter (where te.estado = 'en_revision')              as en_revision,
       coalesce(sum(te.horas_estimadas) filter (where te.estado in ('pendiente','en_curso','por_corregir')), 0) as horas_estimadas_pendientes
  from seg.persona p
  join flujo.trabajo_etapa te on te.responsable_persona_id = p.id
  join flujo.trabajo t on t.id = te.trabajo_id and t.estado not in ('aprobado','descartado','publicado','entregado')
 group by p.id, p.nombres, p.apellidos;

create or replace function aud.fn_auditar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_antes   jsonb;
  v_despues jsonb;
  v_campos  text[];
  v_ref     jsonb;
  v_id      text;
  v_omitir  text[] := array['hash_contrasena','mfa_secreto','token_hash','p256dh','auth_clave','clave_validacion_hash'];
begin
  if tg_op in ('UPDATE','DELETE') then v_antes   := to_jsonb(old) - v_omitir; end if;
  if tg_op in ('INSERT','UPDATE') then v_despues := to_jsonb(new) - v_omitir; end if;

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_campos
      from jsonb_object_keys(v_despues) as k
     where (v_despues -> k) is distinct from (v_antes -> k)
       and k not in ('actualizado_en','actualizado_por');
    if v_campos is null then
      return null;
    end if;
  end if;

  v_ref := coalesce(v_despues, v_antes);
  v_id := coalesce(
    v_ref ->> 'id',
    nullif(concat_ws(':',
      v_ref ->> 'trabajo_id',
      v_ref ->> 'ticket_id',
      v_ref ->> 'etapa_version_id',
      v_ref ->> 'archivo_id',
      v_ref ->> 'comentario_id',
      v_ref ->> 'rol_id',
      v_ref ->> 'permiso_id',
      v_ref ->> 'persona_id',
      v_ref ->> 'clave'
    ), '')
  );

  insert into aud.registro_cambio
    (esquema, tabla, registro_id, operacion, datos_antes, datos_despues, campos_cambiados, usuario_id, ip)
  values
    (tg_table_schema, tg_table_name, v_id,
     left(tg_op, 1), v_antes, v_despues, v_campos,
     aud.usuario_actual(), aud.ip_actual());
  return null;
end $$;

create or replace function flujo.fn_bloquear_version_aprobada() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.estado = 'aprobada' then
      raise exception 'La versión % está aprobada y no se puede borrar', old.id using errcode = 'P0002';
    end if;
    return old;
  end if;
  if old.estado = 'aprobada'
     and (new.estado, new.contenido, new.contenido_texto, new.enlace_externo, new.notas, new.numero, new.trabajo_etapa_id)
         is distinct from
         (old.estado, old.contenido, old.contenido_texto, old.enlace_externo, old.notas, old.numero, old.trabajo_etapa_id) then
    raise exception 'La versión % está aprobada: para cambiarla, Gerencia debe mandarla a rehacer (se crea una versión nueva)', old.id
      using errcode = 'P0002';
  end if;
  return new;
end $$;

-- Índices para filtros frecuentes, permisos, archivos y limpieza
create index if not exists ix_ticket_asignado on tic.ticket (asignado_persona_id) where asignado_persona_id is not null;
create index if not exists ix_delegacion_delegado_act on seg.delegacion (delegado_persona_id) where activo;
create index if not exists ix_delegacion_titular on seg.delegacion (titular_persona_id);
create index if not exists ix_ticket_archivo_archivo on tic.ticket_archivo (archivo_id);
create index if not exists ix_aprobacion_evidencia on flujo.aprobacion (evidencia_archivo_id) where evidencia_archivo_id is not null;
create index if not exists ix_actividad_part_persona on ops.actividad_participante (persona_id) where persona_id is not null;
create index if not exists ix_archivo_subiendo on dam.archivo (actualizado_en) where estado = 'subiendo';
create index if not exists ix_usuario_rol_rol on seg.usuario_rol (rol_id);
create index if not exists ix_evento_seguridad_tipo_fecha on aud.evento_seguridad (tipo, ocurrido_en desc);
create index if not exists ix_sesion_expira on seg.sesion (expira_en);
