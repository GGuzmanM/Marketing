-- =====================================================================
-- 004 - Integridad de triggers, auditoría de credenciales y vistas
--  1. flujo.fn_bloquear_version_aprobada bloquea cualquier UPDATE sobre
--     una versión aprobada (sin columnas modificables sueltas).
--  2. flujo.fn_bloquear_archivos_version valida tanto OLD como NEW en
--     UPDATE para impedir desvincular archivos de una versión aprobada.
--  3. aud.fn_auditar detecta cambios solo de columnas sensibles (ej.
--     hash_contrasena) sin guardar el secreto, y arma registro_id
--     completo para tablas con clave primaria compuesta.
--  4. cfg.siguiente_codigo usa el año en America/Lima.
--  5. rep.v_carga_persona exige p.activo y excluye trabajos en_pausa;
--     rep.v_tiempo_etapa usa desempate determinista (ocurrido_en, id).
-- =====================================================================

create or replace function cfg.siguiente_codigo(p_prefijo text) returns text
language plpgsql as $$
declare v_codigo text;
begin
  insert into cfg.correlativo as c (prefijo, anio, ultimo)
  values (p_prefijo, extract(year from now() at time zone 'America/Lima')::smallint, 1)
  on conflict (prefijo, anio) do update set ultimo = c.ultimo + 1
  returning c.prefijo || '-' || c.anio || '-' || lpad(c.ultimo::text, 5, '0') into v_codigo;
  return v_codigo;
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
  if old.estado = 'aprobada' then
    raise exception 'La versión % está aprobada: para cambiarla, Gerencia debe mandarla a rehacer (se crea una versión nueva)', old.id
      using errcode = 'P0002';
  end if;
  return new;
end $$;

create or replace function flujo.fn_bloquear_archivos_version() returns trigger
language plpgsql as $$
declare v_bloqueada boolean;
begin
  select exists (
    select 1 from flujo.etapa_version
     where id in (
       case when tg_op in ('INSERT','UPDATE') then new.etapa_version_id end,
       case when tg_op in ('UPDATE','DELETE') then old.etapa_version_id end
     )
       and estado = 'aprobada'
  ) into v_bloqueada;
  if v_bloqueada then
    raise exception 'No se pueden cambiar los archivos de una versión aprobada' using errcode = 'P0002';
  end if;
  return coalesce(new, old);
end $$;

create or replace function aud.fn_auditar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_raw_antes   jsonb;
  v_raw_despues jsonb;
  v_antes       jsonb;
  v_despues     jsonb;
  v_campos      text[];
  v_ref         jsonb;
  v_id          text;
  v_omitir      text[] := array['hash_contrasena','mfa_secreto','token_hash','p256dh','auth_clave','clave_validacion_hash'];
begin
  if tg_op in ('UPDATE','DELETE') then
    v_raw_antes := to_jsonb(old);
    v_antes := v_raw_antes - v_omitir;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_raw_despues := to_jsonb(new);
    v_despues := v_raw_despues - v_omitir;
  end if;

  if tg_op = 'UPDATE' then
    -- Detecta también cambios exclusivamente en columnas sensibles sin registrar su valor
    select array_agg(k order by k) into v_campos
      from jsonb_object_keys(v_raw_despues) as k
     where (v_raw_despues -> k) is distinct from (v_raw_antes -> k)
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
      v_ref ->> 'requerimiento_id',
      v_ref ->> 'archivo_id',
      v_ref ->> 'etiqueta_id',
      v_ref ->> 'licencia_id',
      v_ref ->> 'comentario_id',
      v_ref ->> 'usuario_id',
      v_ref ->> 'rol_id',
      v_ref ->> 'permiso_id',
      v_ref ->> 'persona_id',
      v_ref ->> 'rol',
      v_ref ->> 'tipo',
      v_ref ->> 'canal',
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

create or replace view rep.v_carga_persona as
select p.id as persona_id,
       p.nombres || ' ' || p.apellidos as persona,
       count(*) filter (where te.estado in ('pendiente','en_curso'))  as etapas_activas,
       count(*) filter (where te.estado = 'por_corregir')             as por_corregir,
       count(*) filter (where te.estado = 'en_revision')              as en_revision,
       coalesce(sum(te.horas_estimadas) filter (where te.estado in ('pendiente','en_curso','por_corregir')), 0) as horas_estimadas_pendientes
  from seg.persona p
  join flujo.trabajo_etapa te on te.responsable_persona_id = p.id
  join flujo.trabajo t on t.id = te.trabajo_id and t.estado not in ('aprobado','en_pausa','descartado','publicado','entregado')
 where p.activo
 group by p.id, p.nombres, p.apellidos;

create or replace view rep.v_tiempo_etapa as
select te.id as trabajo_etapa_id, t.codigo as trabajo, te.nombre as etapa,
       h.estado_nuevo as estado,
       h.ocurrido_en as desde,
       lead(h.ocurrido_en) over (partition by h.entidad_id order by h.ocurrido_en, h.id) as hasta,
       lead(h.ocurrido_en) over (partition by h.entidad_id order by h.ocurrido_en, h.id) - h.ocurrido_en as duracion
  from flujo.historial_estado h
  join flujo.trabajo_etapa te on te.id = h.entidad_id
  join flujo.trabajo t on t.id = te.trabajo_id
 where h.entidad = 'trabajo_etapa';
