#!/usr/bin/env python3
"""reel.py · de un guion en JSON a un vídeo animado con voz y subtítulos.

  python3 reel.py comprobar                 mira qué falta por instalar
  python3 reel.py nuevo   CARPETA           crea la carpeta con un reel.json de ejemplo
  python3 reel.py validar CARPETA           revisa el reel.json sin gastar tiempo
  python3 reel.py montar  CARPETA           voz + tiempos + composición (sin exportar)
  python3 reel.py hacer   CARPETA           todo, hasta final.mp4
  python3 reel.py hacer   CARPETA --borrador   igual, pero exporta rápido y con menos calidad

Edge TTS pone la voz, Whisper saca el segundo exacto de cada palabra,
HyperFrames anima y exporta, y FFmpeg deja el volumen listo para publicar.
Solo usa la biblioteca estándar de Python 3.9 o posterior. Edge TTS se instala
solo, en un entorno aparte (~/.reel-animado), sin tocar tu Python.
"""
import argparse, array, difflib, html, json, math, os, random, re, shutil
import subprocess, sys, unicodedata, venv, wave
from pathlib import Path

HYPERFRAMES = "hyperframes@0.10.68"          # versión con la que está probado
CASA = Path.home() / ".reel-animado"
AQUI = Path(__file__).resolve().parent
FPS = 30
TIPOS = {
    "gancho": ["texto"], "titular": ["texto"], "dato": ["valor", "texto"],
    "lista": ["items"], "pasos": ["items"], "compara": ["izquierda", "derecha"],
    "ventana": ["texto"], "imagen": ["archivo"], "cta": ["palabra"],
}
VIDEO = {".mp4", ".mov", ".webm"}
FOTO = {".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"}


def salir(msg):
    sys.exit("\n✗ " + msg)


def paso(msg):
    print("▸ " + msg, flush=True)


def correr(cmd, donde=None, que="el comando"):
    r = subprocess.run([str(c) for c in cmd], cwd=donde, capture_output=True,
                       text=True, encoding="utf-8", errors="replace",
                       env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    if r.returncode:
        salir(f"Ha fallado {que}:\n{(r.stdout + r.stderr).strip()[-2500:]}")
    return r.stdout


def binario(nombre):
    ruta = shutil.which(nombre)
    if not ruta:
        salir(f"No encuentro «{nombre}». Ejecuta: reel.py comprobar")
    return ruta


# ── instalación ────────────────────────────────────────────────────────────

def comprobar():
    mal = False
    if sys.version_info < (3, 9):
        print("✗ Python 3.9 o posterior"); mal = True
    else:
        print("✓ Python " + sys.version.split()[0])
    for b in ("ffmpeg", "ffprobe", "npx"):
        ok = shutil.which(b)
        print(("✓ " if ok else "✗ ") + b); mal |= not ok
    nodo = shutil.which("node")
    if nodo:
        v = subprocess.run([nodo, "-v"], capture_output=True, text=True).stdout.strip()
        ok = tuple(int(x) for x in re.findall(r"\d+", v)[:2]) >= (22, 19)
        print(("✓ " if ok else "✗ ") + "Node " + v + ("" if ok else " (hace falta 22.19 o posterior)"))
        mal |= not ok
    else:
        print("✗ Node 22.19 o posterior"); mal = True
    if mal:
        print("\nPara instalar lo que falta:\n"
              "  Mac      brew install node ffmpeg python\n"
              "  Windows  winget install OpenJS.NodeJS.LTS Gyan.FFmpeg Python.Python.3.13\n"
              "  Linux    apt install ffmpeg python3-venv, y Node desde nodejs.org\n"
              "Después, abre una terminal nueva y repite la comprobación.")
        sys.exit(1)
    python_voz()
    print("✓ Edge TTS\n\nTodo listo.")


def python_voz():
    """Python del entorno aparte, con edge-tts dentro. Se crea la primera vez."""
    d = CASA / "venv"
    py = d / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not py.exists():
        paso("Preparo Edge TTS (solo la primera vez)")
        venv.create(d, with_pip=True)
    if subprocess.run([str(py), "-c", "import edge_tts"], capture_output=True).returncode:
        correr([py, "-m", "pip", "install", "-q", "--upgrade", "edge-tts"], que="la instalación de Edge TTS")
    return py


def nuevo(carpeta):
    destino = carpeta / "reel.json"
    if destino.exists():
        salir(f"Ya existe {destino}. No lo piso.")
    carpeta.mkdir(parents=True, exist_ok=True)
    shutil.copy(AQUI.parent / "ejemplos" / "reel.json", destino)
    print(f"✓ {destino}")


# ── el reel.json ───────────────────────────────────────────────────────────

def leer(carpeta):
    f = carpeta / "reel.json"
    if not f.exists():
        salir(f"No encuentro {f}. Créalo con: reel.py nuevo {carpeta}")
    try:
        d = json.loads(f.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        salir(f"reel.json está mal escrito en la línea {e.lineno}: {e.msg}")
    err = []
    if not isinstance(d, dict):
        salir("reel.json tiene que ser un objeto { … }")
    if d.setdefault("formato", "reel") not in ("reel", "youtube"):
        err.append("«formato» tiene que ser reel o youtube")
    d.setdefault("voz", "es-ES-AlvaroNeural")
    d.setdefault("ritmo", "+10%")
    d.setdefault("acento", "#ffd400")
    d.setdefault("firma", "")
    d.setdefault("musica", "")
    if not re.fullmatch(r"[+-]\d{1,2}%", str(d["ritmo"])):
        err.append("«ritmo» va con signo y porcentaje: +10%")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(d["acento"])):
        err.append("«acento» es un color de seis cifras: #ffd400")
    if d["musica"] and not (carpeta / d["musica"]).is_file():
        err.append(f"no encuentro la música: {d['musica']}")
    esc = d.get("escenas")
    if not isinstance(esc, list) or not esc:
        salir("Falta «escenas», con al menos una escena")
    for i, e in enumerate(esc, 1):
        if not isinstance(e, dict) or e.get("tipo") not in TIPOS:
            err.append(f"escena {i}: «tipo» tiene que ser uno de {', '.join(TIPOS)}"); continue
        if not str(e.get("dice", "")).strip():
            err.append(f"escena {i}: falta «dice», lo que dice la voz")
        for campo in TIPOS[e["tipo"]]:
            if e.get(campo) in (None, "", []):
                err.append(f"escena {i} ({e['tipo']}): falta «{campo}»")
        if "items" in TIPOS[e["tipo"]] and isinstance(e.get("items"), list):
            e["items"] = [{"texto": x} if isinstance(x, str) else x for x in e["items"]]
            if any(not isinstance(x, dict) or not x.get("texto") for x in e["items"]):
                err.append(f"escena {i}: cada item necesita «texto»")
            if len(e["items"]) > 5:
                err.append(f"escena {i}: máximo 5 items; divide la escena en dos")
        if e["tipo"] == "compara":
            for l in ("izquierda", "derecha"):
                if not isinstance(e.get(l), dict) or not e[l].get("titulo"):
                    err.append(f"escena {i}: «{l}» necesita «titulo» y, si quieres, «texto»")
        if e["tipo"] == "dato" and not isinstance(e.get("valor"), (int, float)):
            err.append(f"escena {i}: «valor» es un número sin comillas")
        if not isinstance(e.get("desde", 0), (int, float)):
            err.append(f"escena {i}: «desde» es un número sin comillas")
        if e["tipo"] == "imagen" and e.get("archivo"):
            a = carpeta / e["archivo"]
            if not a.is_file():
                err.append(f"escena {i}: no encuentro {e['archivo']}")
            elif a.suffix.lower() not in VIDEO | FOTO:
                err.append(f"escena {i}: formato no admitido: {a.suffix}")
    if err:
        salir("Hay que corregir reel.json:\n  · " + "\n  · ".join(err))
    return d


# ── voz y tiempos ──────────────────────────────────────────────────────────

def duracion(f):
    return float(correr([binario("ffprobe"), "-v", "error", "-show_entries", "format=duration",
                         "-of", "csv=p=0", f], que="ffprobe").strip())


def hacer_voz(d, carpeta, activos):
    """Genera la voz o usa la tuya. Devuelve la ruta del WAV."""
    wav = activos / "voz.wav"
    if d["voz"] == "propia":
        mia = next((carpeta / f"mi-voz{x}" for x in (".wav", ".mp3", ".m4a", ".ogg")
                    if (carpeta / f"mi-voz{x}").is_file()), None)
        if not mia:
            salir("Con «voz»: «propia» tienes que dejar tu grabación como mi-voz.mp3, .wav, .m4a u .ogg")
        paso("Uso tu grabación")
    else:
        paso(f"Edge TTS: genero la voz ({d['voz']})")
        texto = activos / "guion.txt"
        texto.write_text("\n".join(e["dice"].strip() for e in d["escenas"]), encoding="utf-8")
        mia = activos / "voz.mp3"
        correr([python_voz(), "-m", "edge_tts", "-v", d["voz"], f"--rate={d['ritmo']}",
                "-f", texto, "--write-media", mia], que="Edge TTS (¿hay internet? ¿existe esa voz?)")
    # sin silencio al principio: el gancho entra en el primer fotograma
    correr([binario("ffmpeg"), "-y", "-v", "error", "-i", mia, "-af",
            "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,highpass=f=70",
            "-ar", "48000", "-ac", "1", wav], que="la limpieza de la voz")
    return wav


def limpia(p):
    p = unicodedata.normalize("NFD", p.lower())
    return "".join(c for c in p if c.isalnum())


def tiempos(d, activos, wav, total):
    """Tiempos de Whisper, palabras del guion."""
    paso("Whisper: busco el segundo exacto de cada palabra")
    sal = correr([binario("npx"), "-y", HYPERFRAMES, "transcribe", wav, "-d", activos, "-m", "small",
                  "-l", d.get("idioma", "es"), "--engine", "whisper", "--json"], que="Whisper")
    ruta = next((json.loads(l)["transcriptPath"] for l in reversed(sal.splitlines())
                 if l.startswith("{") and "transcriptPath" in l), None)
    if not ruta:
        salir("Whisper no ha devuelto la transcripción")
    oidas = [w for w in json.loads(Path(ruta).read_text(encoding="utf-8")) if limpia(w["text"])]
    guion = [{"t": p, "e": i} for i, e in enumerate(d["escenas"]) for p in e["dice"].split() if limpia(p)]
    if not oidas:
        salir("Whisper no ha oído ninguna palabra. Revisa el audio.")
    a, b = [limpia(w["t"]) for w in guion], [limpia(w["text"]) for w in oidas]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    parecido = sum(m.size for m in sm.get_matching_blocks()) / max(1, len(a))
    if parecido < 0.6:
        salir(f"La voz y el guion solo coinciden en un {parecido:.0%}. "
              "¿La grabación es de este guion? ¿«idioma» es el correcto?")
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "insert":
            continue
        if op == "equal":
            for k in range(i2 - i1):
                guion[i1 + k].update(i=oidas[j1 + k]["start"], f=oidas[j1 + k]["end"])
            continue
        # tramo mal oído («Aerils» por «Hay reels»): reparto su hueco por longitud
        ini = oidas[j1]["start"] if j2 > j1 else (oidas[j1 - 1]["end"] if j1 else 0)
        fin = oidas[j2 - 1]["end"] if j2 > j1 else (oidas[j1]["start"] if j1 < len(oidas) else total)
        suma = sum(len(x) for x in a[i1:i2]); t = ini
        for k in range(i1, i2):
            n = t + max(0, fin - ini) * len(a[k]) / suma
            guion[k].update(i=t, f=n); t = n
    t = 0.0
    for w in guion:                                   # siempre hacia delante
        w["i"] = min(max(w["i"], t), total); w["f"] = min(max(w["f"], w["i"] + 0.04), total); t = w["i"]
    print(f"  {len(guion)} palabras, {parecido:.0%} reconocidas a la primera")
    return guion


# ── efectos de sonido, hechos aquí: sin licencias de nadie ─────────────────

def efectos(cortes, golpes, total, destino):
    sr = 48000
    pista = array.array("f", bytes(4 * int(total * sr)))
    rnd = random.Random(7)
    def suma(t0, muestras):
        p = int(t0 * sr)
        for k, v in enumerate(muestras):
            if 0 <= p + k < len(pista):
                pista[p + k] += v
    n = int(0.34 * sr); aire = []; y = 0.0
    for k in range(n):
        x = k / n; env = math.sin(math.pi * x) ** 2
        y += (0.03 + 0.22 * env) * (rnd.uniform(-1, 1) - y)
        aire.append(y * env * 0.42)
    toque = [math.sin(2 * math.pi * (900 - 2600 * k / sr) * k / sr) * math.exp(-k / sr * 70) * 0.15
             for k in range(int(0.07 * sr))]
    for t in cortes: suma(t - 0.12, aire)
    for t in golpes: suma(t, toque)
    with wave.open(str(destino), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(array.array("h", (int(max(-1, min(1, v)) * 32767) for v in pista)).tobytes())


# ── composición ────────────────────────────────────────────────────────────

class Lienzo:
    def __init__(s, d, total):
        s.reel = d["formato"] == "reel"
        s.w, s.h = (1080, 1920) if s.reel else (1920, 1080)
        # zona limpia: por debajo de la cabecera de la app y por encima de su texto
        s.cw, s.ch, s.cy = (800, 770, 360) if s.reel else (1440, 660, 130)
        s.suby = 1165 if s.reel else 860
        s.total, s.d, s.js, s.golpes = total, d, [], []

    def anima(s, sel, de, a, t):
        s.js.append(f"tl.fromTo({json.dumps(sel)},{json.dumps(de)},{json.dumps({**a, 'immediateRender': True})},{t:.3f});")


def esc(t):
    return html.escape(str(t), quote=True)


def cabe(texto, ancho, alto, ideal, minimo=38, inter=1.04):
    """Cuerpo de letra más grande con el que el texto entra en la caja."""
    pal = str(texto).replace("*", "").split() or [""]
    for px in range(ideal, minimo - 1, -2):
        car = px * 0.62
        if max(len(p) for p in pal) * car > ancho:
            continue
        lineas, x = 1, 0.0
        for p in pal:
            w = len(p) * car
            if x and x + car * 0.5 + w > ancho:
                lineas += 1; x = w
            else:
                x += (car * 0.5 if x else 0) + w
        if lineas * px * inter <= alto:
            return px
    return minimo


def cuando(frase, pal, defecto):
    """Segundo en el que la voz dice esa frase dentro de la escena."""
    if frase:
        busca = [limpia(p) for p in str(frase).split() if limpia(p)]
        tengo = [limpia(p["t"]) for p in pal]
        for k in range(len(tengo) - len(busca) + 1):
            if busca and tengo[k:k + len(busca)] == busca:
                return pal[k]["i"]
        print(f"  aviso: la voz no dice «{frase}» en esa escena; reparto los tiempos")
    return defecto


def titular_html(texto, idb, px, ancho):
    fuera, marca, n = [], False, 0
    for trozo in re.split(r"(\*)", str(texto)):
        if trozo == "*":
            marca = not marca; continue
        pal = trozo.split()
        junto = marca and len(pal) > 1 and (len(" ".join(pal)) + 1) * px * 0.68 <= ancho      # un resaltado corto no se parte
        for j, p in enumerate(pal):
            fuera.append(("<span class=\"nw\">" if junto and j == 0 else "") + f'<span class="p{" m" if marca else ""}" id="{idb}-p{n}">{esc(p)}</span>' + ("</span>" if junto and j == len(pal) - 1 else "")); n += 1
    return " ".join(fuera), n


def escena(L, e, k, ini, fin, pal, activos, carpeta):
    b, t0 = f"e{k}", ini + (0.0 if k == 0 else 0.16)
    tipo, W, H = e["tipo"], L.cw, L.ch
    util = max(0.4, fin - ini)
    entra = lambda sel, t, **de: L.anima(sel, {"opacity": 0, "y": 46, **de},
        {"opacity": 1, "y": 0, "scale": 1, "x": 0, "duration": 0.34, "ease": "back.out(1.5)"}, t)

    if tipo in ("gancho", "titular"):
        px = cabe(e["texto"], W, H, 176 if L.reel else 190)
        cuerpo, n = titular_html(e["texto"], b, px, W)
        h = f'<h1 class="tit" id="{b}-h" style="font-size:{px}px">{cuerpo}</h1>'
        if k == 0:      # el primer fotograma es la miniatura: ya se lee entero
            L.anima(f"#{b}-h", {"scale": 1.1}, {"scale": 1, "duration": 0.4, "ease": "power3.out"}, 0)
        else:
            sep = min(0.09, util * 0.5 / n)
            for i in range(n):
                L.anima(f"#{b}-p{i}", {"opacity": 0, "y": 60}, {"opacity": 1, "y": 0, "duration": 0.26, "ease": "power4.out"}, t0 + i * sep)

    elif tipo == "dato":
        dec = 0 if float(e["valor"]).is_integer() else len(str(e["valor"]).split(".")[1])
        num = f'{e["valor"]:,.{dec}f}'.replace(",", "·").replace(".", ",").replace("·", ".")
        pre, suf = str(e.get("prefijo", "")), str(e.get("sufijo", ""))
        px = cabe("0" * len(pre + num + suf), W, 330, 330, 80, 1)
        tp = cabe(e["texto"], W, 230, 68)
        h = (f'<div class="num" id="{b}-n" style="font-size:{px}px">{esc(pre)}<span id="{b}-v">{num}</span>{esc(suf)}</div>'
             f'<p class="pie" id="{b}-t" style="font-size:{tp}px">{esc(e["texto"])}</p>')
        entra(f"#{b}-n", t0, scale=0.8)
        L.js.append(f'cuenta("#{b}-v",{json.dumps(e.get("desde", 0))},{json.dumps(e["valor"])},{dec},{t0:.3f},{min(1.1, util * 0.6):.3f});')
        entra(f"#{b}-t", t0 + min(0.35, util * 0.3))

    elif tipo in ("lista", "pasos"):
        it = e["items"]; n = len(it); tit = e.get("titulo", "")
        filas = []
        hueco = 22; cab = 130 if tit else 0
        fila = tipo == "pasos" and not L.reel
        ah = (H - cab - hueco * (n - 1)) / n
        px = (min(cabe(x["texto"], (W - 40 * (n - 1)) / n - 56, 250, 58, 30) for x in it) if fila else
              min(cabe(x["texto"], W - 190, min(ah, 180) - 40, 66, 32) for x in it))
        for i, x in enumerate(it):
            t = cuando(x.get("cuando"), pal, ini + util * (0.08 + 0.78 * i / n))
            t = max(t0, min(t - 0.06, fin - 0.45)); L.golpes.append(t)
            sello = str(i + 1) if tipo == "pasos" else "✓"
            filas.append(f'<div class="fila" id="{b}-i{i}"><b>{sello}</b><span style="font-size:{px}px">{esc(x["texto"])}</span></div>')
            entra(f"#{b}-i{i}", t, **({"scale": 0.86} if tipo == "pasos" else {"x": -50, "y": 0}))
        h = ""
        if tit:
            h = f'<h2 class="cab" id="{b}-c" style="font-size:{cabe(tit, W, 110, 66)}px">{esc(tit)}</h2>'
            entra(f"#{b}-c", t0)
        h += f'<div class="filas {"en-fila" if fila else ""} {tipo}">{"".join(filas)}</div>'

    elif tipo == "compara":
        h = ""
        ancho = W if L.reel else (W - 40) / 2
        for i, (l, c) in enumerate((("izquierda", "mal"), ("derecha", "bien"))):
            x = e[l]
            t = cuando(x.get("cuando"), pal, ini + util * (0.05 + 0.45 * i))
            t = max(t0, min(t - 0.06, fin - 0.45)); L.golpes.append(t)
            sub = f'<p style="font-size:{cabe(x["texto"], ancho - 100, 180, 58, 34)}px">{esc(x["texto"])}</p>' if x.get("texto") else ""
            h += (f'<div class="carta {c}" id="{b}-{c}"><i>{"✕" if c == "mal" else "✓"}</i>'
                  f'<h2 style="font-size:{cabe(x["titulo"], ancho - 220, 170, 100)}px">{esc(x["titulo"])}</h2>{sub}</div>')
            entra(f"#{b}-{c}", t, x=-70 if i == 0 else 70, y=0)
            if i:
                L.js.append(f'tl.to("#{b}-mal",{{opacity:0.45,scale:0.96,duration:0.3}},{t:.3f});')
        h = f'<div class="cartas">{h}</div>'

    elif tipo == "ventana":
        txt = str(e["texto"]); px = cabe(txt, W - 100, 300 if e.get("respuesta") else 460, 52, 30, 1.4)
        letras = "".join(f'<span class="l">{esc(c)}</span>' for c in txt)
        resp = ""
        dur = min(1.8, util * (0.5 if e.get("respuesta") else 0.65))
        if e.get("respuesta"):
            resp = f'<div class="resp" id="{b}-r" style="font-size:{cabe(e["respuesta"], W - 170, 150, 50, 30, 1.3)}px">{esc(e["respuesta"])}</div>'
            tr = max(t0 + 0.2, min(t0 + dur + 0.15, fin - 0.45)); L.golpes.append(tr); entra(f"#{b}-r", tr)
        h = (f'<div class="vent" id="{b}-w"><div class="barra"><u></u><u></u><u></u><em>{esc(e.get("titulo", ""))}</em></div>'
             f'<div class="cuerpo"><p id="{b}-x" style="font-size:{px}px">{letras}</p>{resp}</div></div>')
        entra(f"#{b}-w", t0, scale=0.92)
        L.js.append(f'tl.fromTo("#{b}-x .l",{{opacity:0}},{{opacity:1,duration:0.01,stagger:{dur / max(1, len(txt)):.4f}}},{t0 + 0.12:.3f});')

    elif tipo == "imagen":
        a = carpeta / e["archivo"]; nom = f"{b}{a.suffix.lower()}"
        shutil.copy(a, activos / nom)
        tt = e.get("texto", "")
        lado = f'width:{W}px;height:{H - (170 if tt else 0)}px'
        if a.suffix.lower() in VIDEO:
            med = (f'<video class="clip" id="{b}-m" src="assets/{nom}" muted playsinline data-start="{ini:.3f}" '
                   f'data-duration="{fin - ini + (0.3 if fin < L.total else 0):.3f}" data-track-index="{4 + k % 2}"></video>')
        else:
            med = f'<img id="{b}-m" src="assets/{nom}" alt="" class="{"logo" if a.suffix.lower() == ".svg" or e.get("ajuste") == "entera" else ""}">'
        h = f'<div class="marco" id="{b}-f" style="{lado}">{med}</div>'
        entra(f"#{b}-f", t0, scale=0.85)
        if tt:
            h += f'<p class="pie" id="{b}-t" style="font-size:{cabe(tt, W, 140, 62)}px">{esc(tt)}</p>'; entra(f"#{b}-t", t0 + 0.2)

    else:  # cta
        an = e.get("antes", "Comenta"); de = e.get("despues", "")
        h = (f'<p class="pie" id="{b}-a" style="font-size:78px">{esc(an)}</p>'
             f'<div class="clave" id="{b}-k" style="font-size:{cabe(e["palabra"], W - 120, 200, 150, 60, 1)}px">{esc(e["palabra"])}</div>')
        t = max(t0 + 0.15, min(cuando(e.get("cuando"), pal, ini + util * 0.25), fin - 0.5)); L.golpes.append(t)
        entra(f"#{b}-a", t0); entra(f"#{b}-k", t, scale=0.6)
        L.js.append(f'tl.to("#{b}-k",{{scale:1.05,duration:0.3,repeat:{max(1, int((fin - t - 0.4) / 0.3) // 2 * 2 - 1)},yoyo:true,ease:"sine.inOut"}},{t + 0.4:.3f});')
        if de:
            h += f'<p class="pie" id="{b}-d" style="font-size:{cabe(de, W, 150, 56)}px">{esc(de)}</p>'; entra(f"#{b}-d", min(t + 0.3, fin - 0.4))

    fondo = e.get("fondo") or ("oscuro" if k == 0 else "acento" if tipo == "cta" else ("claro", "oscuro")[(k + 1) % 2])
    if fondo not in ("claro", "oscuro", "acento"):
        salir(f"escena {k + 1}: «fondo» es claro, oscuro o acento")
    # la escena siguiente entra empujando por encima: esta aguanta 0,3 s debajo
    dur = fin - ini + (0.3 if fin < L.total else 0)
    if k:
        eje = ("yPercent", "xPercent")[k % 2]
        L.anima(f"#{b}-s", {eje: 100}, {eje: 0, "duration": 0.28, "ease": "expo.out"}, ini)
    L.anima(f"#{b}-z", {"scale": 1}, {"scale": 1.035, "duration": round(dur, 3), "ease": "none"}, ini)
    con_video = tipo == "imagen" and Path(e["archivo"]).suffix.lower() in VIDEO
    if con_video:       # el tiempo lo lleva el <video>; su escena se enciende y se apaga aquí
        L.js.append(f'tl.set("#{b}",{{autoAlpha:0}},0);tl.set("#{b}",{{autoAlpha:1}},{ini:.3f});')
        if fin < L.total:
            L.js.append(f'tl.set("#{b}",{{autoAlpha:0}},{ini + dur:.3f});')
    reloj = "" if con_video else f'data-start="{ini:.3f}" data-duration="{dur:.3f}" data-track-index="{k % 2}" '
    firma = f'<div class="firma">{esc(L.d["firma"])}</div>' if L.d["firma"] else ""
    return (f'<section class="escena{"" if con_video else " clip"}" id="{b}" {reloj}'
            f'style="z-index:{k + 1}" data-layout-allow-overlap data-layout-allow-overflow>'
            f'<div class="suelo {fondo}" id="{b}-s">{firma}<div class="caja" id="{b}-z">{h}</div></div></section>'), fondo


def subtitulos(L, guion, cortes, fondos):
    """Bloques de 1 a 3 palabras, cortando en puntuación, pausas y escenas."""
    bloques, act = [], []
    for k, w in enumerate(guion):
        act.append(w); sig = guion[k + 1] if k + 1 < len(guion) else None
        if (sig is None or len(act) == 3 or re.search(r"[.,;:!?…]$", w["t"]) or sig["e"] != w["e"]
                or sig["i"] - w["f"] > 0.25 or sum(len(x["t"]) for x in act) + len(sig["t"]) > 17):
            bloques.append(act); act = []
    out = []
    for n, bl in enumerate(bloques):
        ini = bl[0]["i"]
        lim = bloques[n + 1][0]["i"] if n + 1 < len(bloques) else L.total
        fin = max(ini + 0.08, min(lim, bl[-1]["f"] + 0.35))
        fin = min(fin, lim) if lim > ini else fin
        pal = " ".join(f'<span id="s{n}-{j}">{esc(re.sub(r"[.,;:]+$", "", w["t"]))}</span>' for j, w in enumerate(bl))
        px = cabe(" ".join(w["t"] for w in bl), 780 if L.reel else 1400, 70, 66, 44, 1)
        out.append(f'<div class="sub clip {fondos[bl[0]["e"]]}" id="s{n}" data-start="{ini:.3f}" data-duration="{fin - ini:.3f}" '
                   f'data-track-index="8" style="font-size:{px}px" data-layout-allow-overlap><div id="s{n}-b">{pal}</div></div>')
        L.anima(f"#s{n}-b", {"scale": 0.9}, {"scale": 1, "duration": 0.1, "ease": "power2.out"}, ini)
        for j, w in enumerate(bl):
            L.js.append(f'tl.set("#s{n}-{j}",{{className:"on"}},{w["i"]:.3f});')
            if j + 1 < len(bl):
                L.js.append(f'tl.set("#s{n}-{j}",{{className:""}},{bl[j + 1]["i"]:.3f});')
    return "".join(out)


def tinta(color):
    r, g, b = (int(color[i:i + 2], 16) for i in (1, 3, 5))
    return "#111111" if 0.299 * r + 0.587 * g + 0.114 * b > 140 else "#ffffff"


CSS = """*{margin:0;padding:0;box-sizing:border-box}
html,body{width:@Wpx;height:@Hpx;overflow:hidden;background:#111}
#root{position:relative;width:@Wpx;height:@Hpx;overflow:hidden;font-family:Inter,sans-serif;--ac:@AC;--tac:@TAC}
.escena{position:absolute;inset:0;overflow:hidden}
.suelo{position:absolute;inset:0;background-size:72px 72px;background-image:linear-gradient(var(--re) 2px,transparent 2px),linear-gradient(90deg,var(--re) 2px,transparent 2px);background-color:var(--fo);color:var(--ti)}
.claro{--fo:#f7f6f2;--ti:#111;--re:#eceae3;--ca:#fff;--bo:#d9d6cc;--ma:var(--ac);--tm:var(--tac)}
.oscuro{--fo:#111;--ti:#fff;--re:#1b1b1b;--ca:#1d1d1d;--bo:#3a3a3a;--ma:var(--ac);--tm:var(--tac)}
.acento{--fo:var(--ac);--ti:var(--tac);--re:transparent;--ca:#fff;--bo:transparent;--ma:#111;--tm:#fff}
.caja{position:absolute;left:@CXpx;top:@CYpx;width:@CWpx;height:@CHpx;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.tit{font-weight:900;line-height:1.04;letter-spacing:-.045em}
.nw{white-space:nowrap}.p{display:inline-block}.p.m{background:var(--ma);color:var(--tm);padding:0 .14em}
.num{font-weight:900;font-variant-numeric:tabular-nums;line-height:1;letter-spacing:-.05em;white-space:nowrap}
.pie{font-weight:700;line-height:1.12;letter-spacing:-.025em;margin-top:34px}
.cab{font-weight:900;letter-spacing:-.035em;line-height:1.05;margin-bottom:36px}
.filas{width:100%;display:flex;flex-direction:column;gap:22px}
.fila{display:flex;align-items:center;gap:30px;text-align:left;background:var(--ca);border:3px solid var(--bo);padding:20px 26px;min-height:@FHpx;color:var(--ti)}
.fila b{flex:0 0 72px;height:72px;display:grid;place-items:center;background:var(--ma);color:var(--tm);font-size:42px;font-weight:900}
.fila span{font-weight:700;line-height:1.05;letter-spacing:-.025em}
.en-fila{flex-direction:row;gap:40px}.en-fila .fila{flex:1 1 0;min-width:0;flex-direction:column;text-align:center;justify-content:center;min-height:330px}
.en-fila .fila b{flex:0 0 72px;width:72px}
.cartas{width:100%;display:flex;flex-direction:@DIR;gap:40px}
.carta{flex:1 1 0;position:relative;text-align:left;background:var(--ca);border:4px solid var(--bo);padding:44px 50px;min-height:360px;color:var(--ti);display:flex;flex-direction:column;justify-content:center}
.carta h2{font-weight:900;letter-spacing:-.035em;line-height:1.05;padding-right:100px}.carta p{font-weight:400;margin-top:18px;line-height:1.2}
.carta i{position:absolute;right:36px;top:36px;width:72px;height:72px;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:42px;background:#d63b32;color:#fff}
.carta.bien{border-color:var(--ma)}.carta.bien i{background:var(--ma);color:var(--tm)}
.vent{width:100%;background:#fff;color:#111;border:3px solid #cfccc2;border-radius:26px;overflow:hidden;text-align:left;box-shadow:0 26px 60px rgba(0,0,0,.2)}
.barra{display:flex;align-items:center;gap:14px;padding:22px 28px;background:#edebe4}
.barra u{width:24px;height:24px;border-radius:50%;background:#ff5f57}.barra u+u{background:#febc2e}.barra u+u+u{background:#28c840}
.barra em{font:700 30px 'JetBrains Mono',monospace;color:#5d5a52;margin-left:12px}
.cuerpo{padding:44px 50px 50px;min-height:300px}.cuerpo p{font-family:'JetBrains Mono',monospace;line-height:1.4;overflow-wrap:break-word}
.resp{margin-top:34px;background:var(--ac);color:var(--tac);font-weight:700;line-height:1.3;padding:26px 34px}
.marco{overflow:hidden;border-radius:44px;background:#fff;box-shadow:0 22px 50px rgba(0,0,0,.35)}
.marco img,.marco video{display:block;width:100%;height:100%;object-fit:cover}.marco img.logo{object-fit:contain;padding:90px}
.clave{margin-top:34px;background:var(--ma);color:var(--tm);font-weight:900;letter-spacing:-.03em;line-height:1;padding:44px 60px}
.sub{position:absolute;left:0;width:@Wpx;top:@SYpx;text-align:center;font-weight:900;letter-spacing:-.02em;line-height:1.15;color:var(--ti);z-index:900}
.sub.claro,.sub.oscuro,.sub.acento{background:none}
.sub{word-spacing:.12em}.sub .on{color:var(--ac)}.sub.claro .on{background:var(--ac);color:var(--tac);box-shadow:0 0 0 6px var(--ac)}.sub.acento .on{background:var(--ma);color:var(--tm);box-shadow:0 0 0 6px var(--ma)}
.firma{position:absolute;left:0;width:@Wpx;top:@FYpx;text-align:center;font:700 32px 'JetBrains Mono',monospace;color:var(--ti);opacity:.62}
"""


def montar(d, carpeta):
    proy = carpeta / "proyecto"; activos = proy / "assets"
    activos.mkdir(parents=True, exist_ok=True)
    wav = hacer_voz(d, carpeta, activos)
    voz_s = duracion(wav)
    guion = tiempos(d, activos, wav, voz_s)
    total = math.ceil((voz_s + 0.5) * FPS) / FPS
    cuadro = lambda t: round(t * FPS) / FPS
    n = len(d["escenas"])
    grupos = [[w for w in guion if w["e"] == k] for k in range(n)]
    if any(not g for g in grupos):
        salir("Hay una escena cuyo «dice» no tiene palabras")
    ini = [0.0] + [cuadro(max(0, g[0]["i"] - 0.1)) for g in grupos[1:]] + [total]
    for k in range(n):
        if ini[k + 1] - ini[k] < 0.7:
            salir(f"La escena {k + 1} dura menos de 0,7 s. Júntala con la de al lado.")
        if ini[k + 1] - ini[k] > 7:
            print(f"  aviso: la escena {k + 1} dura {ini[k + 1] - ini[k]:.1f} s. Mejor partirla en dos.")
    paso("Monto las animaciones")
    L = Lienzo(d, total)
    hechas = [escena(L, e, k, ini[k], ini[k + 1], grupos[k], activos, carpeta) for k, e in enumerate(d["escenas"])]
    subs = subtitulos(L, guion, ini, [f for _, f in hechas])
    efectos(ini[1:-1], L.golpes, total, activos / "efectos.wav")
    audio = [("voz", "voz.wav", voz_s, 1), ("efectos", "efectos.wav", total, 0.6)]
    if d["musica"]:
        correr([binario("ffmpeg"), "-y", "-v", "error", "-stream_loop", "-1", "-i", carpeta / d["musica"], "-t", total,
                "-af", f"loudnorm=I=-34:TP=-6,afade=t=out:st={max(0, total - 1.5):.2f}:d=1.5", "-ar", "48000",
                activos / "musica.wav"], que="la preparación de la música")
        audio.append(("musica", "musica.wav", total, 1))
    son = "".join(f'<audio id="{i}" src="assets/{f}" data-start="0" data-duration="{s:.3f}" data-track-index="{10 + k}" data-volume="{v}"></audio>'
                  for k, (i, f, s, v) in enumerate(audio))
    css = CSS
    for a, b in (("@TAC", tinta(d["acento"])), ("@AC", d["acento"]), ("@CX", (L.w - L.cw) // 2), ("@CY", L.cy), ("@CW", L.cw),
                 ("@CH", L.ch), ("@SY", L.suby), ("@FY", 288 if L.reel else 60), ("@FHpx", "148px" if L.reel else "116px"), ("@DIR", "column" if L.reel else "row"),
                 ("@W", L.w), ("@H", L.h)):
        css = css.replace(a, str(b))
    (proy / "index.html").write_text(f"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width={L.w}, height={L.h}">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>{css}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{total:.3f}" data-width="{L.w}" data-height="{L.h}" data-fps="{FPS}">
{chr(10).join(h for h, _ in hechas)}
{subs}{son}
</div>
<script>
const tl=gsap.timeline({{paused:true}});
function cuenta(sel,ini,fin,dec,t,dur){{
  const el=document.querySelector(sel),o={{v:ini}};
  const pinta=()=>{{const [a,b]=o.v.toFixed(dec).split(".");el.textContent=a.replace(/\\B(?=(\\d{{3}})+(?!\\d))/g,".")+(b?","+b:"");}};
  tl.fromTo(o,{{v:ini}},{{v:fin,duration:dur,ease:"power3.out",onUpdate:pinta}},t);
}}
{chr(10).join(L.js)}
window.__timelines=window.__timelines||{{}};
window.__timelines["main"]=tl;
</script></body></html>""", encoding="utf-8")
    (proy / "hyperframes.json").write_text('{"name":"reel"}', encoding="utf-8")
    mapa = [{"escena": k + 1, "tipo": e["tipo"], "inicio": ini[k], "fin": ini[k + 1]} for k, e in enumerate(d["escenas"])]
    (carpeta / "tiempos.json").write_text(json.dumps(mapa, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"  {n} escenas, {total:.1f} s")
    return proy, mapa


def exportar(d, carpeta, proy, mapa, borrador):
    paso("HyperFrames: exporto (tarda unos minutos)")
    crudo = proy / "crudo.mp4"
    correr([binario("npx"), "-y", HYPERFRAMES, "render", proy, "-o", crudo, "-f", FPS,
            "-q", "draft" if borrador else "delivery", "--quiet"], que="HyperFrames")
    paso("FFmpeg: ajusto el volumen a −14 LUFS")
    final = carpeta / "final.mp4"
    correr([binario("ffmpeg"), "-y", "-v", "error", "-i", crudo, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
            "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", final], que="el máster")
    # una captura de cada escena, para revisarlo de un vistazo
    medios = [int((m["inicio"] + 0.8 * (m["fin"] - m["inicio"])) * FPS) for m in mapa]
    sel = "+".join(f"eq(n\\,{m})" for m in medios); col = min(5, len(medios)); fil = math.ceil(len(medios) / col)
    correr([binario("ffmpeg"), "-y", "-v", "error", "-i", final, "-vf",
            f"select='{sel}',scale={'270:480' if d['formato'] == 'reel' else '480:270'},tile={col}x{fil}:padding=8",
            "-frames:v", "1", "-fps_mode", "vfr", carpeta / "revision.jpg"], que="la hoja de revisión")
    print(f"\n✓ {final}  ({duracion(final):.1f} s)\n✓ {carpeta / 'revision.jpg'}  (una captura por escena: mírala antes de publicar)")


def main():
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("orden", choices=["comprobar", "nuevo", "validar", "montar", "hacer"])
    p.add_argument("carpeta", nargs="?", type=Path)
    p.add_argument("--borrador", action="store_true", help="exporta rápido, con menos calidad")
    a = p.parse_args()
    if a.orden == "comprobar":
        return comprobar()
    if not a.carpeta:
        salir("Dime la carpeta del reel")
    c = a.carpeta.resolve()
    if a.orden == "nuevo":
        return nuevo(c)
    d = leer(c)
    if a.orden == "validar":
        seg = sum(len(e["dice"].split()) for e in d["escenas"]) / 2.7
        return print(f"✓ reel.json correcto: {len(d['escenas'])} escenas, unos {seg:.0f} s")
    proy, mapa = montar(d, c)
    if a.orden == "hacer":
        exportar(d, c, proy, mapa, a.borrador)
    else:
        print(f"\nVista previa:  npx {HYPERFRAMES} preview \"{proy}\"")


if __name__ == "__main__":
    main()
