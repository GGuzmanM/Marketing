-- =====================================================================
-- 002 - Campos del formulario de un trabajo según el grupo del tipo de pieza
-- (RF-21). Se guardan como parámetro para poder ajustarlos sin tocar código
-- cuando Marketing confirme la lista final. Los valores que llena la persona
-- quedan en flujo.trabajo.datos.
-- Tipos de campo: texto | numero | opcion (con "opciones").
-- =====================================================================
insert into cfg.parametro (clave, valor, descripcion) values
 ('trabajo.campos_por_grupo', '{
    "impreso": [
      {"clave": "medidas",  "etiqueta": "Medidas", "tipo": "texto", "ayuda": "Ejemplo: 3 x 1 m"},
      {"clave": "material", "etiqueta": "Material", "tipo": "texto", "ayuda": "Ejemplo: vinil, couché 150 g"},
      {"clave": "cantidad", "etiqueta": "Cantidad", "tipo": "numero"},
      {"clave": "acabado",  "etiqueta": "Acabado", "tipo": "texto", "ayuda": "Ejemplo: laminado mate, troquelado"}
    ],
    "digital": [
      {"clave": "formato", "etiqueta": "Formato", "tipo": "opcion", "opciones": ["Vertical 9:16", "Cuadrado 1:1", "Horizontal 16:9", "Otro"]},
      {"clave": "destino", "etiqueta": "Dónde se publica", "tipo": "texto", "ayuda": "Ejemplo: Instagram y pantallas"}
    ],
    "presentacion": [
      {"clave": "laminas",  "etiqueta": "N.º de láminas", "tipo": "numero"},
      {"clave": "programa", "etiqueta": "Programa", "tipo": "opcion", "opciones": ["PowerPoint", "Canva", "PDF", "Otro"]}
    ],
    "formato_area": [
      {"clave": "area_uso", "etiqueta": "Área que lo usará", "tipo": "texto"},
      {"clave": "editable", "etiqueta": "Formato editable", "tipo": "opcion", "opciones": ["Word", "Excel", "PDF", "Otro"]}
    ],
    "video": [
      {"clave": "duracion", "etiqueta": "Duración aproximada", "tipo": "texto", "ayuda": "Ejemplo: 30 segundos"},
      {"clave": "formato",  "etiqueta": "Formato", "tipo": "opcion", "opciones": ["Vertical 9:16", "Horizontal 16:9", "Cuadrado 1:1"]},
      {"clave": "destino",  "etiqueta": "Dónde se publica", "tipo": "texto", "ayuda": "Ejemplo: TikTok e Instagram"}
    ]
  }'::jsonb,
  'Campos del formulario de un trabajo según el grupo del tipo de pieza (texto, numero u opcion)')
on conflict (clave) do nothing;
