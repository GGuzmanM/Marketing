# Genera los diagramas de flujo (carriles verticales) en SVG.
import sys, os, html

FONT = "Calibri, Arial, sans-serif"
FS = 13          # tamaño de letra
LH = 15.5        # alto de línea
HH = 34          # alto encabezado de carril
PAD = 14         # margen superior/inferior


class Diagrama:
    def __init__(self, carriles, ancho_carril=230, separacion=26):
        self.carriles = carriles
        self.LW = ancho_carril
        self.GAP = separacion
        self.sep_fila = {}
        self.nodos = {}
        self.aristas = []
        self.notas = []
        self.filas = 0

    def cx(self, c):
        return c * self.LW + self.LW / 2

    def cy(self, f):
        i = int(f)
        base = HH + PAD + sum(self.alt[:i]) + self.alt[i] / 2
        if f == i:
            return base
        sig = HH + PAD + sum(self.alt[:i + 1]) + self.alt[i + 1] / 2 if i + 1 < len(self.alt) else base + self.alt[i]
        return base + (sig - base) * (f - i)

    def preparar(self):
        alt = []
        for f in range(self.filas):
            hs = [n["h"] for n in self.nodos.values() if n["f"] == f]
            hs += [n["h"] for n in self.notas if int(n["f"]) == f and n["f"] == f]
            alt.append(max(hs or [40]) + self.sep_fila.get(f, self.GAP))
        self.alt = alt
        for n in list(self.nodos.values()) + self.notas:
            n["x"] = self.cx(n["c"]) + n.get("dx", 0)
            n["y"] = self.cy(n["f"])

    def nodo(self, id, carril, fila, tipo, texto, ancho=None):
        lineas = texto.split("\n")
        if tipo == "decision":
            w = ancho or 150
            h = max(62, len(lineas) * LH + 34)
        elif tipo in ("inicio", "fin"):
            w = ancho or 150
            h = max(34, len(lineas) * LH + 14)
        else:
            w = ancho or (self.LW - 44)
            h = max(40, len(lineas) * LH + 14)
        self.nodos[id] = dict(c=carril, f=fila, t=tipo, txt=lineas, w=w, h=h)
        self.filas = max(self.filas, fila + 1)

    def nota(self, carril, fila, texto, ancho=None, dx=0):
        lineas = texto.split("\n")
        w = ancho or (self.LW - 36)
        h = len(lineas) * (LH - 1) + 12
        self.notas.append(dict(c=carril, f=fila, dx=dx, w=w, h=h, txt=lineas))
        self.filas = max(self.filas, int(fila) + 1)

    def flecha(self, a, b, sa="b", sb="t", etiqueta=None, via=None):
        self.aristas.append((a, b, sa, sb, etiqueta, via))

    # ---------- geometría ----------
    def puerto(self, id, lado):
        n = self.nodos[id]
        off = float(lado[1:]) if len(lado) > 1 else 0
        lado = lado[0]
        if lado in "tb":
            return (n["x"] + off, n["y"] + (-1 if lado == "t" else 1) * n["h"] / 2)
        return (n["x"] + (-1 if lado == "l" else 1) * n["w"] / 2, n["y"] + off)

    def ruta(self, a, b, sa, sb, via):
        x0, y0 = self.puerto(a, sa)
        x1, y1 = self.puerto(b, sb)
        sa, sb = sa[0], sb[0]
        if callable(via):
            via = via(self)
        if isinstance(via, list):
            return [(x0, y0), *via, (x1, y1)]
        V, H = ("t", "b"), ("l", "r")
        if sa in V and sb in V:
            if abs(x0 - x1) < 0.5:
                return [(x0, y0), (x1, y1)]
            ym = via if via is not None else (y0 + y1) / 2
            return [(x0, y0), (x0, ym), (x1, ym), (x1, y1)]
        if sa in H and sb in H:
            if sa == sb:
                X = via if via is not None else (max(x0, x1) + 18 if sa == "r" else min(x0, x1) - 18)
                return [(x0, y0), (X, y0), (X, y1), (x1, y1)]
            if abs(y0 - y1) < 0.5:
                return [(x0, y0), (x1, y1)]
            xm = via if via is not None else (x0 + x1) / 2
            return [(x0, y0), (xm, y0), (xm, y1), (x1, y1)]
        if sa in H and sb in V:
            return [(x0, y0), (x1, y0), (x1, y1)]
        return [(x0, y0), (x0, y1), (x1, y1)]

    # ---------- dibujo ----------
    def texto(self, x, y, lineas, peso="normal", tam=FS, anchor="middle", color="#000"):
        y0 = y - (len(lineas) - 1) * LH / 2 + tam * 0.35
        out = []
        for i, l in enumerate(lineas):
            out.append(f'<text x="{x:.1f}" y="{y0 + i * LH:.1f}" font-family="{FONT}" font-size="{tam}" '
                       f'font-weight="{peso}" text-anchor="{anchor}" fill="{color}">{html.escape(l)}</text>')
        return "\n".join(out)

    def svg(self):
        self.preparar()
        W = self.LW * len(self.carriles)
        Hh = HH + PAD * 2 + sum(self.alt)
        o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W + 2}" height="{Hh + 2}" viewBox="-1 -1 {W + 2} {Hh + 2}">',
             f'<rect x="-1" y="-1" width="{W + 2}" height="{Hh + 2}" fill="#fff"/>']
        # carriles
        for i, nombre in enumerate(self.carriles):
            x = i * self.LW
            o.append(f'<rect x="{x}" y="0" width="{self.LW}" height="{HH}" fill="#D9D9D9" stroke="#404040" stroke-width="1"/>')
            o.append(self.texto(x + self.LW / 2, HH / 2, nombre.split("\n"), peso="bold", tam=13))
            if i > 0:
                o.append(f'<line x1="{x}" y1="{HH}" x2="{x}" y2="{Hh}" stroke="#7F7F7F" stroke-width="1"/>')
        o.append(f'<rect x="0" y="0" width="{W}" height="{Hh}" fill="none" stroke="#404040" stroke-width="1.2"/>')
        # notas (debajo de todo)
        for n in self.notas:
            x, y, w, h = n["x"] - n["w"] / 2, n["y"] - n["h"] / 2, n["w"], n["h"]
            o.append(f'<path d="M{x},{y} h{w - 10} l10,10 v{h - 10} h{-w} z" fill="#FFF9DB" stroke="#A6A6A6" stroke-width="1"/>')
            o.append(f'<path d="M{x + w - 10},{y} v10 h10" fill="none" stroke="#A6A6A6" stroke-width="1"/>')
            yy = n["y"] - (len(n["txt"]) - 1) * (LH - 1) / 2 + 11.5 * 0.35
            for i, l in enumerate(n["txt"]):
                o.append(f'<text x="{x + 8}" y="{yy + i * (LH - 1):.1f}" font-family="{FONT}" font-size="11.5" '
                         f'font-style="italic" fill="#404040">{html.escape(l)}</text>')
        # aristas
        for a, b, sa, sb, et, via in self.aristas:
            pts = self.ruta(a, b, sa, sb, via)
            d = " ".join(f"{'M' if i == 0 else 'L'}{x:.1f},{y:.1f}" for i, (x, y) in enumerate(pts))
            o.append(f'<path d="{d}" fill="none" stroke="#000" stroke-width="1.1"/>')
            (xa, ya), (xb, yb) = pts[-2], pts[-1]
            if abs(xb - xa) > abs(yb - ya):
                s = 1 if xb > xa else -1
                tri = [(xb, yb), (xb - 8 * s, yb - 4), (xb - 8 * s, yb + 4)]
            else:
                s = 1 if yb > ya else -1
                tri = [(xb, yb), (xb - 4, yb - 8 * s), (xb + 4, yb - 8 * s)]
            o.append('<polygon points="' + " ".join(f"{x:.1f},{y:.1f}" for x, y in tri) + '" fill="#000"/>')
            if isinstance(et, tuple):
                px, py = pts[et[1]]
                o.append(self.texto(px + et[2], py + et[3], [et[0]], tam=11.5, anchor=et[4]))
            elif et:
                x0, y0 = pts[0]
                sa = sa[0]
                if sa == "b":
                    o.append(self.texto(x0 + 6, y0 + 12, [et], tam=11.5, anchor="start"))
                elif sa == "t":
                    o.append(self.texto(x0 + 6, y0 - 8, [et], tam=11.5, anchor="start"))
                elif sa == "r":
                    o.append(self.texto(x0 + 5, y0 - 8, [et], tam=11.5, anchor="start"))
                else:
                    o.append(self.texto(x0 - 5, y0 - 8, [et], tam=11.5, anchor="end"))
        # nodos
        for n in self.nodos.values():
            x, y, w, h = n["x"], n["y"], n["w"], n["h"]
            if n["t"] in ("inicio", "fin"):
                o.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="{h / 2}" '
                         f'fill="#F2F2F2" stroke="#000" stroke-width="{1.1 if n["t"] == "inicio" else 2}"/>')
            elif n["t"] == "decision":
                o.append(f'<polygon points="{x},{y - h / 2} {x + w / 2},{y} {x},{y + h / 2} {x - w / 2},{y}" '
                         f'fill="#fff" stroke="#000" stroke-width="1.1"/>')
            elif n["t"] == "sub":
                o.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.1"/>')
                o.append(f'<line x1="{x - w / 2 + 8}" y1="{y - h / 2}" x2="{x - w / 2 + 8}" y2="{y + h / 2}" stroke="#000" stroke-width="1"/>')
                o.append(f'<line x1="{x + w / 2 - 8}" y1="{y - h / 2}" x2="{x + w / 2 - 8}" y2="{y + h / 2}" stroke="#000" stroke-width="1"/>')
            elif n["t"] == "sistema":
                o.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" fill="#EDF2F8" stroke="#000" stroke-width="1.1"/>')
            else:
                o.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.1"/>')
            o.append(self.texto(x, y, n["txt"], tam=FS if n["t"] != "decision" else 12.5))
        o.append("</svg>")
        return "\n".join(o)


# =====================================================================
dest = sys.argv[1]
os.makedirs(dest, exist_ok=True)
figs = {}

# ---------- 1. Solicitud de trabajo (ticket) ----------
d = Diagrama(["Área solicitante", "Coordinación o Gerencia", "Equipo de Marketing"], 228)
d.nodo("i1", 0, 0, "inicio", "Necesita una pieza")
d.nodo("i2", 2, 0, "inicio", "Pedido de palabra")
d.nodo("s1", 0, 1, "tarea", "Llena el formulario de\nsolicitud (red interna)")
d.nodo("m1", 2, 1, "tarea", "Registra el pedido como\n\"verbal\" e indica quién pidió")
d.nodo("c1", 1, 2, "sistema", "Ticket con código\n(TK-2026-00001)")
d.nodo("c2", 1, 3, "decision", "¿Aprueba?")
d.nodo("s2", 0, 3, "tarea", "Recibe el motivo\ndel rechazo")
d.nodo("f0", 0, 4, "fin", "Fin")
d.nodo("c3", 1, 4, "tarea", "Asigna subárea,\nresponsable y prioridad")
d.nodo("m2", 2, 5, "sub", "Realiza el trabajo\n(flujo Audiovisual\no Diseño gráfico)")
d.nodo("s3", 0, 6, "tarea", "Revisa la pieza\nentregada")
d.nodo("s4", 0, 7, "decision", "¿Conforme?")
d.nodo("f1", 0, 8, "fin", "Ticket cerrado")
d.nota(1, 8, "Si el solicitante da su\nconformidad de palabra,\nMarketing la registra\nindicando el medio.", ancho=176)
d.flecha("i1", "s1"); d.flecha("i2", "m1")
d.flecha("s1", "c1", "b", "l"); d.flecha("m1", "c1", "b", "r")
d.flecha("c1", "c2")
d.flecha("c2", "s2", "l", "r", "No")
d.flecha("s2", "f0")
d.flecha("c2", "c3", "b", "t", "Sí")
d.flecha("c3", "m2", "b", "l")
d.flecha("m2", "s3", "b", "r")
d.flecha("s3", "s4")
d.flecha("s4", "f1", "b", "t", "Sí")
d.flecha("s4", "m2", "r", "r", "No: indica qué corregir", via=2 * 228 + 220)
figs["01_solicitud_ticket"] = d

# ---------- 2. Audiovisual ----------
d = Diagrama(["Equipo audiovisual", "Líder audiovisual\n(revisión interna)", "Gerencia\n(o Coordinación)"], 240)
A0 = 184   # ancho de las tareas del carril 1 (deja canal a la izquierda para los retornos)
d.nodo("i", 0, 0, "inicio", "Ticket asignado")
d.nodo("g1", 0, 1, "tarea", "1. Guion\nRedacta el guion en el sistema", A0)
d.nodo("g2", 2, 1, "decision", "¿Aprueba\nel guion?")
d.nodo("p", 0, 2, "tarea", "2. Preproducción\nActores, podóloga, consultorio,\nsede y fecha de grabación", A0)
d.nodo("gr", 0, 3, "tarea", "3. Grabación\nRegistra fecha, horas, sede\ny participantes (sin archivo)", A0)
d.nodo("ma", 0, 4, "tarea", "4. Material\nDescarga y ordena el material", A0)
d.nodo("ed", 0, 5, "tarea", "5. Edición\nSube la versión (v1, v2…)", A0)
d.nodo("l1", 1, 6, "decision", "¿Revisión\ninterna OK?")
d.nodo("g3", 2, 7, "decision", "¿Aprueba la\nedición?")
d.nodo("g4", 2, 8, "decision", "¿Qué se\nrehace?")
d.nodo("pu", 0, 9, "tarea", "6. Publicación\nRed, fecha, orgánico o pauta\ny enlace", A0)
d.nodo("f", 0, 10, "fin", "Trabajo cerrado")
d.sep_fila[8] = 46
d.nota(2, 3.5, "Si la doctora responde por\nWhatsApp o en persona,\nel líder registra su decisión\nindicando el medio.", ancho=190)
d.nota(1, 3.5, "Toda observación lleva\nmotivo y genera una\nversión nueva. La\nanterior se conserva.", ancho=176)
d.nota(1, 7, "Gerencia elige desde qué\netapa se rehace. Si pide\nrehacer todo, se vuelve al\nguion y lo anterior se guarda.", ancho=180)
d.flecha("i", "g1")
d.flecha("g1", "g2", "r", "l")
d.flecha("g2", "g1", "t", "t+55", "No", via=lambda d: d.cy(1) - 40)
d.flecha("g2", "p", "b", "r", "Sí", via=None)
d.flecha("p", "gr"); d.flecha("gr", "ma"); d.flecha("ma", "ed")
d.flecha("ed", "l1", "r", "t")
d.flecha("l1", "ed", "l", "b", "No")
d.flecha("l1", "g3", "r", "t", "Sí")
d.flecha("g3", "pu", "r", "r", ("Sí", 0, 5, -8, "start"), via=3 * 240 - 10)
d.flecha("g3", "g4", "b", "t", "No")
d.flecha("g4", "ed", "l", "l", ("Corregir solo la edición", 1, 12, -7, "start"), via=19)
yR = lambda d: d.cy(8) + d.nodos["g4"]["h"] / 2 + 22
d.flecha("g4", "g1", "b", "l", ("Rehacer todo: vuelve al guion", 2, 12, -7, "start"),
         via=lambda d: [(d.nodos["g4"]["x"], yR(d)), (8, yR(d)), (8, d.cy(1))])
d.flecha("pu", "f")
figs["02_flujo_audiovisual"] = d

# ---------- 3. Diseño gráfico ----------
d = Diagrama(["Solicitante", "Diseño gráfico", "Compras (Renzo)"], 228)
d.nodo("i", 1, 0, "inicio", "Ticket asignado")
d.nodo("d1", 1, 1, "tarea", "Diseña la pieza y sube\nla versión (AI, PSD, PDF…)")
d.nodo("s1", 0, 2, "decision", "¿Valida\nla pieza?")
d.nodo("d2", 1, 3, "decision", "¿Qué tipo\nde pieza?")
d.nodo("s2", 0, 4, "tarea", "Recibe el formato\neditable (Word, Excel)")
d.nodo("d3", 1, 4, "tarea", "Publica o entrega\nel archivo final")
d.nodo("c1", 2, 3, "sistema", "Recibe el pedido de\nimpresión (RQ-2026-…)")
d.nodo("c2", 2, 4, "tarea", "Cotiza, compra e imprime\ncon el proveedor")
d.nodo("c3", 2, 5, "tarea", "Traslada a la sede\n(entrega o instalación)")
d.nodo("d4", 1, 6, "tarea", "Registra el cierre: publicado,\nentregado o instalado\n(con foto si es impreso)")
d.nodo("f", 1, 7, "fin", "Trabajo cerrado")
d.nota(2, 1.3, "Si el solicitante responde\nde palabra, Diseño registra\nsu conformidad y el medio.", ancho=184)
d.flecha("i", "d1")
d.flecha("d1", "s1", "l", "t")
d.flecha("s1", "d1", "r", "b", "No: corrige (v2, v3…)")
d.sep_fila[2] = 44
d.flecha("s1", "d2", "b", "t", ("Sí", 0, 6, 14, "start"), via=lambda d: d.cy(2) + 52)
d.flecha("d2", "d3", "b", "t", "Digital")
d.flecha("d2", "c1", "r", "l", "Impresa")
d.flecha("d2", "s2", "l", "t", ("Formato", 1, 8, -7, "start"))
d.flecha("c1", "c2"); d.flecha("c2", "c3")
d.flecha("c3", "d4", "b", "r")
d.flecha("d3", "d4")
d.flecha("s2", "d4", "b", "l")
d.flecha("d4", "f")
figs["03_flujo_diseno_grafico"] = d

# ---------- 4. Aprobación y registro en nombre de Gerencia ----------
d = Diagrama(["Equipo de Marketing", "Sistema", "Gerencia\n(o Coordinación)"], 228)
d.nodo("i", 0, 0, "inicio", "Versión lista")
d.nodo("e1", 0, 1, "tarea", "Envía la versión\na revisión")
d.nodo("s1", 1, 2, "sistema", "Avisa al celular de\nGerencia y Coordinación")
d.nodo("g1", 2, 3, "decision", "¿Responde en\nel sistema?")
d.nodo("g2", 2, 4, "tarea", "Aprueba u observa\ndesde el celular")
d.nodo("e2", 0, 4, "tarea", "Recibe la respuesta por\nWhatsApp, llamada o\nen persona")
d.nodo("e3", 0, 5, "tarea", "Registra la decisión en\nsu nombre: medio y\ncaptura (opcional)")
d.nodo("s2", 1, 6, "sistema", "Guarda quién decidió, quién\nregistró, medio, fecha y hora\n(no se puede borrar)")
d.nodo("s3", 1, 7, "decision", "¿Aprobado?")
d.nodo("s4", 1, 8, "sistema", "Bloquea la versión y\npasa a la siguiente etapa")
d.nodo("e4", 0, 8, "tarea", "Corrige desde la etapa\nindicada (nueva versión)")
d.nodo("f", 1, 9, "fin", "Fin")
d.flecha("i", "e1")
d.flecha("e1", "s1", "b", "l")
d.flecha("s1", "g1", "r", "t")
d.flecha("g1", "g2", "b", "t", "Sí")
d.flecha("g1", "e2", "l", "t", "No")
d.flecha("e2", "e3")
d.flecha("g2", "s2", "b", "r")
d.flecha("e3", "s2", "b", "l")
d.flecha("s2", "s3")
d.flecha("s3", "s4", "b", "t", "Sí")
d.flecha("s3", "e4", "l", "t", "No")
d.flecha("e4", "e1", "l", "l", via=10)
d.flecha("s4", "f")
figs["04_aprobacion_gerencia"] = d

# ---------- 5. Pedidos a Compras ----------
d = Diagrama(["Marketing (Diseño o Audiovisual)", "Compras y Logística (Renzo)"], 300)
d.nodo("i", 0, 0, "inicio", "Necesita una compra, impresión,\ntraslado o movilidad", ancho=230)
d.nodo("m1", 0, 1, "tarea", "Crea el requerimiento (RQ) y lo\nvincula al trabajo o evento")
d.nodo("c1", 1, 2, "sistema", "Llega a su bandeja\nEstado: Pendiente")
d.nodo("c2", 1, 3, "decision", "¿Información\ncompleta?")
d.nodo("m2", 0, 3, "tarea", "Completa lo que falta\nEstado: Observado")
d.nodo("c3", 1, 4, "tarea", "Cotiza y gestiona\nEstado: En gestión")
d.nodo("c4", 1, 5, "tarea", "Programa fecha, chofer o impresión\nEstado: Programado")
d.nodo("c5", 1, 6, "tarea", "Atiende y adjunta comprobante\nEstado: Atendido")
d.nodo("m3", 0, 7, "tarea", "Recibe el aviso y continúa\ncon su trabajo")
d.nodo("f", 0, 8, "fin", "Fin")
d.flecha("i", "m1")
d.flecha("m1", "c1", "b", "l-11")
d.flecha("c1", "c2")
d.flecha("c2", "m2", "l", "r", "No")
d.flecha("m2", "c1", "t+70", "l+11")
d.flecha("c2", "c3", "b", "t", "Sí")
d.flecha("c3", "c4"); d.flecha("c4", "c5")
d.flecha("c5", "m3", "b", "r")
d.flecha("m3", "f")
figs["05_pedidos_compras"] = d

for nombre, dg in figs.items():
    with open(os.path.join(dest, nombre + ".svg"), "w", encoding="utf-8") as fh:
        fh.write(dg.svg())
    print(nombre)
