# Diagrama entidad-relación del núcleo del sistema (estilo Visio, notación pata de gallo)
import sys, html, os, json
BD = json.load(open('bd.json', encoding='utf8'))
NULO = {(t['esquema'] + '.' + t['tabla'], c['col']): c['nulo'] for t in BD['tablas'] for c in t['columnas']}

FONT = 'Calibri, Arial, sans-serif'
W_BOX, HH, RH = 184, 24, 16
X0, GAP_X = 18, 66
GAP_Y = 46

cajas = {
    # nombre: (columna, fila, [(col, marca)])
    'compras.requerimiento':   (0, 0, [('id', 'PK'), ('codigo', ''), ('trabajo_id', 'FK'), ('estado', '')]),
    'ops.actividad':           (0, 1, [('id', 'PK'), ('trabajo_id', 'FK'), ('fecha', ''), ('duracion_min', '')]),
    'pub.publicacion':         (0, 2, [('id', 'PK'), ('trabajo_id', 'FK'), ('canal_id', 'FK'), ('publicado_en', '')]),
    'flujo.etapa_version_archivo': (0, 3, [('etapa_version_id', 'FK'), ('archivo_id', 'FK')]),
    'dam.archivo':             (0, 4, [('id', 'PK'), ('ruta_relativa', ''), ('hash_sha256', '')]),
    'tic.ticket':              (1, 0, [('id', 'PK'), ('codigo', ''), ('estado', '')]),
    'flujo.trabajo':           (1, 1, [('id', 'PK'), ('codigo', ''), ('ticket_id', 'FK'), ('plantilla_id', 'FK'), ('estado', '')]),
    'flujo.trabajo_etapa':     (1, 2, [('id', 'PK'), ('trabajo_id', 'FK'), ('plantilla_etapa_id', 'FK'), ('estado', '')]),
    'flujo.etapa_version':     (1, 3, [('id', 'PK'), ('trabajo_etapa_id', 'FK'), ('numero', ''), ('estado', '')]),
    'flujo.aprobacion':        (1, 4, [('id', 'PK'), ('etapa_version_id', 'FK'), ('plantilla_nivel_id', 'FK'), ('decision', ''), ('canal', '')]),
    'flujo.plantilla':         (2, 1, [('id', 'PK'), ('codigo', ''), ('nombre', '')]),
    'flujo.plantilla_etapa':   (2, 2, [('id', 'PK'), ('plantilla_id', 'FK'), ('orden', ''), ('nombre', '')]),
    'flujo.plantilla_nivel':   (2, 4, [('id', 'PK'), ('plantilla_etapa_id', 'FK'), ('nivel', ''), ('tipo_aprobador', '')]),
}

alto = {k: HH + len(v[2]) * RH + 6 for k, v in cajas.items()}
filas = max(v[1] for v in cajas.values()) + 1
alto_fila = [max(alto[k] for k, v in cajas.items() if v[1] == f) for f in range(filas)]
y_fila = []
y = 16
for f in range(filas):
    y_fila.append(y)
    y += alto_fila[f] + GAP_Y
H_TOTAL = y - GAP_Y + 16
W_TOTAL = X0 * 2 + 3 * W_BOX + 2 * GAP_X

def geo(n):
    c, f, _ = cajas[n]
    x = X0 + c * (W_BOX + GAP_X)
    cy = y_fila[f] + alto_fila[f] / 2
    return x, cy - alto[n] / 2, W_BOX, alto[n]

def punto(n, lado, off=0):
    x, y, w, h = geo(n)
    return {'t': (x + w / 2 + off, y), 'b': (x + w / 2 + off, y + h),
            'l': (x, y + h / 2 + off), 'r': (x + w, y + h / 2 + off)}[lado]

o = []
def caja(n):
    x, y, w, h = geo(n)
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.1"/>')
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{HH}" fill="#D9D9D9" stroke="#000" stroke-width="1.1"/>')
    o.append(f'<text x="{x + w / 2}" y="{y + 16}" font-family="{FONT}" font-size="12" font-weight="bold" text-anchor="middle">{html.escape(n)}</text>')
    for i, (col, marca) in enumerate(cajas[n][2]):
        yy = y + HH + 15 + i * RH
        peso = 'bold' if marca == 'PK' else 'normal'
        o.append(f'<text x="{x + 8}" y="{yy}" font-family="{FONT}" font-size="11.5" font-weight="{peso}" fill="#000">{html.escape(col)}</text>')
        if marca:
            o.append(f'<text x="{x + w - 8}" y="{yy}" font-family="{FONT}" font-size="10.5" text-anchor="end" fill="#595959">{marca}</text>')

def unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = (dx * dx + dy * dy) ** 0.5
    return dx / L, dy / L

def relacion(hijo, lado_h, padre, lado_p, fk, via=(), off_h=0, off_p=0):
    """Línea de hijo (muchos) a padre (uno), con pata de gallo en el hijo y barra en el padre."""
    a, b = punto(hijo, lado_h, off_h), punto(padre, lado_p, off_p)
    pts = [a, *via, b]
    o.append('<path d="M' + ' L'.join(f'{p[0]:.1f},{p[1]:.1f}' for p in pts) + '" fill="none" stroke="#000" stroke-width="1.1"/>')
    # pata de gallo (muchos) en el hijo
    ux, uy = unit(pts[0], pts[1]); px, py = -uy, ux
    tip = (a[0] + ux * 13, a[1] + uy * 13)
    for s in (-7, 0, 7):
        o.append(f'<line x1="{tip[0]:.1f}" y1="{tip[1]:.1f}" x2="{a[0] + px * s:.1f}" y2="{a[1] + py * s:.1f}" stroke="#000" stroke-width="1.1"/>')
    bx, by = a[0] + ux * 17, a[1] + uy * 17
    o.append(f'<line x1="{bx - px * 6:.1f}" y1="{by - py * 6:.1f}" x2="{bx + px * 6:.1f}" y2="{by + py * 6:.1f}" stroke="#000" stroke-width="1.1"/>')
    # dos barras (uno y solo uno) en el padre
    ux, uy = unit(pts[-1], pts[-2]); px, py = -uy, ux
    cx, cy = b[0] + ux * 7, b[1] + uy * 7
    o.append(f'<line x1="{cx - px * 6:.1f}" y1="{cy - py * 6:.1f}" x2="{cx + px * 6:.1f}" y2="{cy + py * 6:.1f}" stroke="#000" stroke-width="1.1"/>')
    if NULO[(hijo, fk)]:   # cero o uno: círculo
        cx, cy = b[0] + ux * 16, b[1] + uy * 16
        o.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.5" fill="#fff" stroke="#000" stroke-width="1.1"/>')
    else:                  # uno y solo uno: segunda barra
        cx, cy = b[0] + ux * 12, b[1] + uy * 12
        o.append(f'<line x1="{cx - px * 6:.1f}" y1="{cy - py * 6:.1f}" x2="{cx + px * 6:.1f}" y2="{cy + py * 6:.1f}" stroke="#000" stroke-width="1.1"/>')

for n in cajas:
    caja(n)

# cadena principal
relacion('flujo.trabajo', 't', 'tic.ticket', 'b', 'ticket_id')
relacion('flujo.trabajo_etapa', 't', 'flujo.trabajo', 'b', 'trabajo_id')
relacion('flujo.etapa_version', 't', 'flujo.trabajo_etapa', 'b', 'trabajo_etapa_id')
relacion('flujo.aprobacion', 't', 'flujo.etapa_version', 'b', 'etapa_version_id')
# plantillas
relacion('flujo.trabajo', 'r', 'flujo.plantilla', 'l', 'plantilla_id')
relacion('flujo.trabajo_etapa', 'r', 'flujo.plantilla_etapa', 'l', 'plantilla_etapa_id')
relacion('flujo.aprobacion', 'r', 'flujo.plantilla_nivel', 'l', 'plantilla_nivel_id')
relacion('flujo.plantilla_etapa', 't', 'flujo.plantilla', 'b', 'plantilla_id')
relacion('flujo.plantilla_nivel', 't', 'flujo.plantilla_etapa', 'b', 'plantilla_etapa_id')
# satélites del trabajo
xm = X0 + W_BOX + GAP_X / 2
_, cy_t = punto('flujo.trabajo', 'l')
ra = punto('compras.requerimiento', 'r')
relacion('compras.requerimiento', 'r', 'flujo.trabajo', 'l', 'trabajo_id', via=[(xm, ra[1]), (xm, cy_t - 22)], off_p=-22)
relacion('ops.actividad', 'r', 'flujo.trabajo', 'l', 'trabajo_id')
pa = punto('pub.publicacion', 'r')
relacion('pub.publicacion', 'r', 'flujo.trabajo', 'l', 'trabajo_id', via=[(xm, pa[1]), (xm, cy_t + 22)], off_p=22)
# archivos
relacion('flujo.etapa_version_archivo', 'r', 'flujo.etapa_version', 'l', 'etapa_version_id')
relacion('flujo.etapa_version_archivo', 'b', 'dam.archivo', 't', 'archivo_id')

svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W_TOTAL}" height="{H_TOTAL:.0f}" viewBox="0 0 {W_TOTAL} {H_TOTAL:.0f}">'
       f'<rect width="100%" height="100%" fill="#fff"/>' + ''.join(o) + '</svg>')
os.makedirs(sys.argv[1], exist_ok=True)
open(os.path.join(sys.argv[1], 'er_nucleo.svg'), 'w', encoding='utf8').write(svg)
print('ok', W_TOTAL, round(H_TOTAL))
