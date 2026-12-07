import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const dir = process.argv[2];
const db = new PGlite();
const leer = f => readFileSync(`${dir}/${f}`, 'utf8');

await db.exec(leer('01_esquema.sql'));
console.log('esquema OK');
await db.exec(leer('02_datos_iniciales.sql'));
console.log('datos iniciales OK');

const q = async (sql, params) => (await db.query(sql, params)).rows;
const esperaError = async (nombre, sql) => {
  try { await db.exec(sql); console.log(`FALLA: ${nombre} no lanzó error`); process.exitCode = 1; }
  catch (e) { console.log(`OK (rechazado): ${nombre} -> ${e.message}`); }
};

// Escenario: personas y usuarios
await db.exec(`
  insert into seg.persona (nombres, apellidos, area_id) values
   ('Admin','TI',(select id from cat.area where codigo='TI')),
   ('Yasica','',(select id from cat.area where codigo='GER')),
   ('Lizet','Díaz',(select id from cat.area where codigo='MKT_AV')),
   ('Mateo','Palomino',(select id from cat.area where codigo='MKT_AV')),
   ('Mayra','Zelada',(select id from cat.area where codigo='MKT_DIS'));
  insert into seg.usuario (persona_id, usuario, hash_contrasena)
   select id, lower(nombres), '$2b$12$fake' from seg.persona where nombres <> 'Yasica';
  insert into seg.usuario_rol (usuario_id, rol_id, motivo)
   select u.id, r.id, 'prueba' from seg.usuario u join seg.persona p on p.id=u.persona_id
     join seg.rol r on r.codigo = case p.nombres when 'Admin' then 'admin_ti' when 'Lizet' then 'lider_av'
                                   when 'Mateo' then 'practicante' when 'Mayra' then 'coordinador' end;
`);

const uid = async n => (await q(`select u.id from seg.usuario u join seg.persona p on p.id=u.persona_id where p.nombres=$1`, [n]))[0].id;
const pid = async n => (await q(`select id from seg.persona where nombres=$1`, [n]))[0].id;
const [uMateo, uLizet, uMayra] = [await uid('Mateo'), await uid('Lizet'), await uid('Mayra')];
const [pYasica, pLizet, pMateo] = [await pid('Yasica'), await pid('Lizet'), await pid('Mateo')];

// Ticket desde formulario (sin usuario) y aprobación por la coordinadora
await db.exec(`
  insert into tic.ticket (origen, solicitante_nombre, solicitante_area_id, solicitante_sede_id, titulo, descripcion)
  values ('formulario','Recepción Lince',(select id from cat.area where codigo='REC'),(select id from cat.sede where codigo='LIN'),
          'Reel de bienvenida','Video corto para la sede');
`);
await db.transaction(async tx => {
  await tx.exec(`set local app.usuario_id = '${uMayra}'`);
  await tx.exec(`update tic.ticket set estado='aprobado', area_destino_id=(select id from cat.area where codigo='MKT_AV') where id=1`);
  await tx.exec(`insert into flujo.aprobacion (ticket_id, decision, aprobador_persona_id) values (1,'aprobado',(select persona_id from seg.usuario where id=${uMayra}))`);
});
console.log('ticket:', await q(`select codigo, estado from tic.ticket`));

// Trabajo con etapas copiadas de la plantilla
await db.transaction(async tx => {
  await tx.exec(`set local app.usuario_id = '${uMateo}'`);
  await tx.exec(`
    insert into flujo.trabajo (ticket_id, plantilla_id, area_id, titulo, responsable_persona_id, estado)
    values (1,(select id from flujo.plantilla where codigo='AV_PIEZA'),(select id from cat.area where codigo='MKT_AV'),
            'Reel bienvenida Lince', ${pMateo}, 'en_curso');
    insert into flujo.trabajo_etapa (trabajo_id, plantilla_etapa_id, orden, nombre, responsable_persona_id)
    select 1, pe.id, pe.orden, pe.nombre, ${pMateo} from flujo.plantilla_etapa pe
     where pe.plantilla_id=(select id from flujo.plantilla where codigo='AV_PIEZA');
    insert into flujo.etapa_version (trabajo_etapa_id, numero, contenido_texto, estado, enviada_en, enviada_por, nivel_pendiente)
    values (1, 1, 'Escena 1: recepción...', 'enviada', now(), ${uMateo}, 1);
  `);
});
console.log('trabajo:', await q(`select codigo, estado from flujo.trabajo`));

// Lizet registra que Yasica rechazó por WhatsApp -> sin canal debe fallar
await db.exec(`set app.usuario_id = '${uLizet}'`);
await esperaError('tercero sin canal',
  `insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, comentario, aprobador_persona_id)
   values (1,(select pn.id from flujo.plantilla_nivel pn join flujo.plantilla_etapa pe on pe.id=pn.plantilla_etapa_id where pe.codigo='GUION'),
           'rechazado','Cambiar el inicio', ${pYasica})`);
await db.exec(`
  insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, comentario, aprobador_persona_id, canal, etapa_retorno_id)
  values (1,(select pn.id from flujo.plantilla_nivel pn join flujo.plantilla_etapa pe on pe.id=pn.plantilla_etapa_id where pe.codigo='GUION'),
          'rechazado','Cambiar el inicio', ${pYasica}, 'whatsapp', 1);
  update flujo.etapa_version set estado='rechazada', cerrada_en=now() where id=1;
  update flujo.trabajo_etapa set ciclos=ciclos+1, estado='por_corregir' where id=1;
  insert into flujo.etapa_version (trabajo_etapa_id, numero, contenido_texto, estado, enviada_en, enviada_por, origen_aprobacion_id, nivel_pendiente)
  values (1, 2, 'Escena 1 (nuevo inicio)...', 'enviada', now(), ${uMateo}, (select max(id) from flujo.aprobacion), 1);
  insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, aprobador_persona_id, canal)
  values (2,(select pn.id from flujo.plantilla_nivel pn join flujo.plantilla_etapa pe on pe.id=pn.plantilla_etapa_id where pe.codigo='GUION'),
          'aprobado', ${pYasica}, 'whatsapp');
  update flujo.etapa_version set estado='aprobada', cerrada_en=now() where id=2;
  update flujo.trabajo_etapa set estado='aprobada', terminado_en=now() where id=1;
`);
console.log('aprobaciones terceros:', await q(`select referencia, decision, canal, aprobador, registrado_por from rep.v_aprobaciones_terceros`));

await esperaError('editar versión aprobada', `update flujo.etapa_version set contenido_texto='hack' where id=2`);
await esperaError('borrar aprobación', `delete from flujo.aprobacion where id=1`);
await esperaError('modificar auditoría', `update aud.registro_cambio set usuario_id=null`);
await esperaError('rechazo sin motivo', `insert into flujo.aprobacion (ticket_id, decision, aprobador_persona_id, canal) values (1,'rechazado',${pYasica},'verbal')`);

// Autoaprobación: nivel 2 de Edición prohíbe al autor; nivel 1 lo permite
await db.exec(`set app.usuario_id = '${uLizet}'`);
await db.exec(`insert into flujo.etapa_version (trabajo_etapa_id, numero, estado, enviada_en, enviada_por) values (5,1,'enviada',now(),${uLizet})`);
await db.exec(`insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, aprobador_persona_id)
  values (3,(select pn.id from flujo.plantilla_nivel pn join flujo.plantilla_etapa pe on pe.id=pn.plantilla_etapa_id where pe.codigo='EDICION' and pn.nivel=1),'aprobado',${pLizet})`);
console.log('OK: autoaprobación permitida en revisión interna');
await esperaError('autoaprobación en nivel Gerencia',
  `insert into flujo.aprobacion (etapa_version_id, plantilla_nivel_id, decision, aprobador_persona_id)
   values (3,(select pn.id from flujo.plantilla_nivel pn join flujo.plantilla_etapa pe on pe.id=pn.plantilla_etapa_id where pe.codigo='EDICION' and pn.nivel=2),'aprobado',${pLizet})`);

console.log('historial:', (await q(`select entidad, entidad_id, estado_anterior, estado_nuevo, usuario_id from flujo.historial_estado order by id`)).length, 'filas');
console.log('auditoría por tabla:', await q(`select esquema||'.'||tabla t, operacion, count(*)::int n from aud.registro_cambio group by 1,2 order by 1,2`));
const secreto = await q(`select count(*)::int n from aud.registro_cambio where datos_despues ? 'hash_contrasena'`);
console.log('hash en auditoría:', secreto[0].n === 0 ? 'OK, excluido' : 'FALLA');
console.log('permisos Mayra:', (await q(`select permiso from rep.v_permisos_vigentes where usuario_id=$1`, [uMayra])).length);
for (const v of ['v_reporte_dia','v_carga_persona','v_tiempo_etapa','v_rondas_correccion']) {
  await q(`select * from rep.${v} limit 1`); console.log(`vista ${v} OK`);
}
