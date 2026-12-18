#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
yt.py · conexión con la API oficial de YouTube para la skill youtube-agentes.

Sólo usa la biblioteca estándar de Python 3: no hay nada que instalar.

  python3 yt.py conectar [--cliente RUTA.json] [--manual] [--url "DIRECCION"]
  python3 yt.py estado
  python3 yt.py get  RECURSO clave=valor ...
  python3 yt.py post RECURSO clave=valor ... --json '{...}'
  python3 yt.py put  RECURSO clave=valor ... --json '{...}'
  python3 yt.py miniatura ID_DEL_VIDEO imagen.jpg
  python3 yt.py transcripcion ID_DEL_VIDEO        (sólo vídeos del propio canal)

RECURSO es el de la API de datos (channels, videos, search, commentThreads,
comments, comments/setModerationStatus, playlistItems, channelSections,
playlists, captions…) o la palabra «analytics» para los informes de YouTube
Analytics.

Las credenciales viven en ~/.youtube-agente (o en la carpeta que diga la
variable YT_AGENTE_DIR). Este programa no imprime nunca un token.
"""

import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import datetime, timedelta, timezone

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
API = "https://youtube.googleapis.com/youtube/v3/"
SUBIDA = "https://youtube.googleapis.com/upload/youtube/v3/"
ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports"

# force-ssl: leer el canal, responder y moderar comentarios, editar vídeos.
# yt-analytics.readonly: leer las estadísticas. Nada de dinero ni de borrar el canal.
PERMISOS = [
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
]

PUERTO_MANUAL = 8765
ESPERA = 300  # segundos que se espera a que la persona autorice en el navegador


def carpeta():
    ruta = os.environ.get("YT_AGENTE_DIR") or os.path.join(os.path.expanduser("~"), ".youtube-agente")
    ruta = os.path.expanduser(ruta)
    os.makedirs(ruta, mode=0o700, exist_ok=True)
    try:
        os.chmod(ruta, 0o700)
    except OSError:
        pass
    return ruta


def ruta(nombre):
    return os.path.join(carpeta(), nombre)


def fallo(mensaje, codigo=1):
    sys.stderr.write("ERROR: " + mensaje.rstrip() + "\n")
    sys.exit(codigo)


def leer(nombre):
    try:
        with open(ruta(nombre), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None
    except ValueError:
        fallo("El archivo %s está dañado. Bórralo y vuelve a conectar." % ruta(nombre))


def guardar(nombre, datos):
    destino = ruta(nombre)
    provisional = destino + ".tmp"
    descriptor = os.open(provisional, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as f:
        json.dump(datos, f)
    os.replace(provisional, destino)
    try:
        os.chmod(destino, 0o600)
    except OSError:
        pass


# ───────────────────────────── cliente de Google ─────────────────────────────

def buscar_cliente_descargado():
    """El JSON que Google deja en Descargas al crear el cliente de OAuth."""
    candidatos = []
    casa = os.path.expanduser("~")
    for sub in ("Downloads", "Descargas", "Desktop", "Escritorio"):
        d = os.path.join(casa, sub)
        if not os.path.isdir(d):
            continue
        for nombre in os.listdir(d):
            if nombre.startswith("client_secret") and nombre.endswith(".json"):
                completo = os.path.join(d, nombre)
                candidatos.append((os.path.getmtime(completo), completo))
    candidatos.sort(reverse=True)
    return candidatos[0][1] if candidatos else None


def cliente(origen=None):
    """Devuelve (client_id, client_secret). Copia el JSON a la carpeta si hace falta."""
    destino = ruta("client_secret.json")
    if origen:
        origen = os.path.expanduser(origen)
        if not os.path.isfile(origen):
            fallo("No encuentro el archivo %s" % origen)
    elif not os.path.isfile(destino):
        origen = buscar_cliente_descargado()
        if not origen:
            fallo(
                "Falta el archivo del cliente de Google.\n"
                "Descárgalo de Google Cloud (Clientes → tu cliente de escritorio → Descargar JSON)\n"
                "y vuelve a ejecutar:  yt.py conectar --cliente RUTA/AL/client_secret_XXXX.json"
            )
        print("Uso el cliente de Google que he encontrado en: %s" % origen)
    if origen and os.path.abspath(origen) != os.path.abspath(destino):
        shutil.copyfile(origen, destino)
        try:
            os.chmod(destino, 0o600)
        except OSError:
            pass
    datos = leer("client_secret.json") or {}
    if "installed" not in datos:
        if "web" in datos:
            fallo(
                "Ese cliente es de tipo «Aplicación web». Crea otro de tipo «App de escritorio»\n"
                "(Desktop app) en Google Cloud, descarga su JSON y vuelve a conectar con --cliente."
            )
        fallo("El archivo no es un cliente de OAuth de Google (falta la clave «installed»).")
    c = datos["installed"]
    return c["client_id"], c.get("client_secret", "")


# ───────────────────────────────── peticiones ────────────────────────────────

def http(metodo, url, cabeceras=None, cuerpo=None):
    """Devuelve (estado, bytes). No lanza excepción por un 4xx o 5xx."""
    peticion = urllib.request.Request(url, data=cuerpo, method=metodo, headers=cabeceras or {})
    try:
        with urllib.request.urlopen(peticion, timeout=60) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except urllib.error.URLError as e:
        fallo("No hay conexión con Google (%s). Comprueba la red y vuelve a probar." % e.reason)


def pedir_token(campos):
    estado, cuerpo = http(
        "POST", TOKEN_URL,
        {"Content-Type": "application/x-www-form-urlencoded"},
        urllib.parse.urlencode(campos).encode(),
    )
    try:
        datos = json.loads(cuerpo.decode("utf-8", "replace"))
    except ValueError:
        datos = {}
    return estado, datos


def token_de_acceso():
    t = leer("token.json")
    if not t or not t.get("refresh_token"):
        fallo("El canal no está conectado todavía. Ejecuta:  yt.py conectar")
    if t.get("access_token") and t.get("caduca", 0) - time.time() > 60:
        return t["access_token"]
    cid, secreto = cliente()
    estado, datos = pedir_token({
        "client_id": cid, "client_secret": secreto,
        "refresh_token": t["refresh_token"], "grant_type": "refresh_token",
    })
    if estado != 200 or "access_token" not in datos:
        if datos.get("error") == "invalid_grant":
            fallo(
                "Google ha caducado o revocado la autorización.\n"
                "Si la app sigue en modo «Prueba» en Google Cloud, caduca cada 7 días: publícala\n"
                "(Público → Publicar aplicación) y vuelve a ejecutar:  yt.py conectar"
            )
        fallo("Google no ha renovado el acceso: %s" % (datos.get("error_description") or datos.get("error") or estado))
    t["access_token"] = datos["access_token"]
    t["caduca"] = time.time() + int(datos.get("expires_in", 3600))
    guardar("token.json", t)
    return t["access_token"]


PISTAS = {
    "quotaExceeded": "Se ha agotado la cuota de hoy de la API (se repone a medianoche, hora del Pacífico).",
    "rateLimitExceeded": "Demasiadas llamadas seguidas. Espera un minuto.",
    "commentsDisabled": "Ese vídeo tiene los comentarios desactivados.",
    "forbidden": "La cuenta conectada no tiene permiso para esto en ese canal o ese vídeo.",
    "insufficientPermissions": "Falta un permiso: vuelve a ejecutar  yt.py conectar  y acepta las dos casillas.",
    "accessNotConfigured": "Esa API no está activada en tu proyecto de Google Cloud (YouTube Data API v3 y YouTube Analytics API).",
    "channelNotFound": "La cuenta de Google conectada no tiene canal de YouTube.",
}


def explicar_error(estado, cuerpo):
    try:
        datos = json.loads(cuerpo.decode("utf-8", "replace"))
    except ValueError:
        fallo("La API ha respondido %s: %s" % (estado, cuerpo[:300].decode("utf-8", "replace")))
    err = datos.get("error", {})
    if not isinstance(err, dict):
        fallo("La API ha respondido %s: %s" % (estado, err))
    motivos = [e.get("reason", "") for e in err.get("errors", []) if isinstance(e, dict)]
    for d in err.get("details", []) or []:
        if isinstance(d, dict) and d.get("reason"):
            motivos.append(d["reason"])
    texto = "La API ha respondido %s: %s" % (estado, err.get("message", ""))
    if motivos:
        texto += "\nMotivo: " + ", ".join(m for m in motivos if m)
    for m in motivos:
        clave = m[0].lower() + m[1:] if m and not m.isupper() else m
        if clave in PISTAS:
            texto += "\n" + PISTAS[clave]
            break
        if m == "SERVICE_DISABLED":
            texto += "\n" + PISTAS["accessNotConfigured"]
            break
    fallo(texto)


def dia_del_pacifico():
    # La cuota se repone a medianoche del Pacífico; UTC-8 es aproximación suficiente.
    return (datetime.now(timezone.utc) - timedelta(hours=8)).strftime("%Y-%m-%d")


def apuntar_busqueda():
    c = leer("cuota.json") or {}
    hoy = dia_del_pacifico()
    if c.get("dia") != hoy:
        c = {"dia": hoy, "busquedas": 0}
    c["busquedas"] += 1
    guardar("cuota.json", c)
    sys.stderr.write("Búsquedas de hoy: %d de 100\n" % c["busquedas"])


def llamar(metodo, recurso, parametros, cuerpo=None, tipo="application/json", base=None, crudo=False):
    recurso = recurso.strip("/")
    if recurso == "analytics":
        url = ANALYTICS
    else:
        url = (base or API) + recurso
    if parametros:
        url += "?" + urllib.parse.urlencode(parametros)
    cabeceras = {"Authorization": "Bearer " + token_de_acceso(), "Accept": "application/json"}
    if cuerpo is not None:
        cabeceras["Content-Type"] = tipo
    if recurso == "search" and metodo == "GET":
        apuntar_busqueda()
    estado, respuesta = http(metodo, url, cabeceras, cuerpo)
    if estado >= 400:
        explicar_error(estado, respuesta)
    if crudo:
        return respuesta
    if not respuesta:
        return {}
    try:
        return json.loads(respuesta.decode("utf-8"))
    except ValueError:
        return {"respuesta": respuesta.decode("utf-8", "replace")}


def mostrar(datos):
    print(json.dumps(datos, ensure_ascii=False, indent=2))


# ───────────────────────────────── conectar ──────────────────────────────────

def direccion_de_autorizacion(cid, redireccion, estado, reto):
    return AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": cid,
        "redirect_uri": redireccion,
        "response_type": "code",
        "scope": " ".join(PERMISOS),
        "access_type": "offline",
        "prompt": "consent",
        "state": estado,
        "code_challenge": reto,
        "code_challenge_method": "S256",
    })


def canjear(codigo, pendiente):
    cid, secreto = cliente()
    estado, datos = pedir_token({
        "client_id": cid, "client_secret": secreto, "code": codigo,
        "code_verifier": pendiente["verificador"],
        "redirect_uri": pendiente["redireccion"],
        "grant_type": "authorization_code",
    })
    if estado != 200 or "access_token" not in datos:
        fallo("Google no ha aceptado el código: %s\nVuelve a ejecutar  yt.py conectar  y repite la autorización."
              % (datos.get("error_description") or datos.get("error") or estado))
    if not datos.get("refresh_token"):
        fallo("Google no ha dado acceso permanente. Vuelve a ejecutar  yt.py conectar.")
    concedidos = datos.get("scope", "").split()
    guardar("token.json", {
        "refresh_token": datos["refresh_token"],
        "access_token": datos["access_token"],
        "caduca": time.time() + int(datos.get("expires_in", 3600)),
        "permisos": concedidos,
    })
    try:
        os.remove(ruta("pendiente.json"))
    except OSError:
        pass
    faltan = [p for p in PERMISOS if concedidos and p not in concedidos]
    if faltan:
        print("AVISO: en la pantalla de Google no marcaste todas las casillas. Sin ellas, parte de la skill no funciona.")
        print("Vuelve a ejecutar  yt.py conectar  y marca las dos.")
    estado_del_canal()


def pagina(texto):
    cuerpo = ("<!doctype html><meta charset='utf-8'><title>YouTube conectado</title>"
              "<body style='font-family:sans-serif;background:#0b0b0b;color:#f7f7f7;padding:3em'>"
              "<h2>%s</h2><p>Ya puedes cerrar esta pestaña y volver a tu agente.</p>" % texto).encode()
    return (b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: "
            + str(len(cuerpo)).encode() + b"\r\nConnection: close\r\n\r\n" + cuerpo)


def esperar_codigo(servidor, estado_esperado):
    limite = time.time() + ESPERA
    while time.time() < limite:
        servidor.settimeout(max(1, limite - time.time()))
        try:
            conexion, _ = servidor.accept()
        except socket.timeout:
            break
        with conexion:
            conexion.settimeout(5)
            try:
                linea = conexion.recv(8192).decode("latin-1").split("\r\n")[0]
            except (socket.timeout, OSError):
                continue
            partes = linea.split(" ")
            if len(partes) < 2:
                continue
            consulta = urllib.parse.parse_qs(urllib.parse.urlsplit(partes[1]).query)
            if "error" in consulta:
                conexion.sendall(pagina("No se ha dado el permiso."))
                fallo("En la pantalla de Google se ha cancelado el permiso (%s)." % consulta["error"][0])
            if "code" not in consulta:
                conexion.sendall(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                continue  # el navegador pidiendo el favicon, por ejemplo
            if consulta.get("state", [""])[0] != estado_esperado:
                conexion.sendall(pagina("Esta autorización no corresponde a esta conexión."))
                fallo("La respuesta no corresponde a esta conexión. Vuelve a ejecutar  yt.py conectar.")
            conexion.sendall(pagina("Canal conectado."))
            return consulta["code"][0]
    fallo(
        "No ha llegado la autorización en %d minutos.\n"
        "Si el navegador acabó en una página que no carga (127.0.0.1), copia esa dirección entera y ejecuta:\n"
        "  yt.py conectar --url \"LA_DIRECCION\"" % (ESPERA // 60)
    )


def conectar(args):
    origen = opcion(args, "--cliente")
    pegada = opcion(args, "--url")
    manual = "--manual" in args

    if pegada:
        pendiente = leer("pendiente.json")
        if not pendiente:
            fallo("No hay ninguna conexión a medias. Ejecuta primero:  yt.py conectar --manual")
        consulta = urllib.parse.parse_qs(urllib.parse.urlsplit(pegada.strip()).query)
        if "code" not in consulta:
            fallo("Esa dirección no trae el código. Copia la dirección completa de la barra del navegador, la que empieza por http://127.0.0.1")
        if consulta.get("state", [""])[0] != pendiente["estado"]:
            fallo("Esa dirección es de un intento anterior. Ejecuta  yt.py conectar --manual  y usa la dirección nueva.")
        canjear(consulta["code"][0], pendiente)
        return

    cid, _ = cliente(origen)
    verificador = secrets.token_urlsafe(64)
    reto = base64.urlsafe_b64encode(hashlib.sha256(verificador.encode()).digest()).rstrip(b"=").decode()
    estado = secrets.token_urlsafe(24)

    servidor = None
    if manual:
        puerto = PUERTO_MANUAL
    else:
        servidor = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        servidor.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        servidor.bind(("127.0.0.1", 0))
        servidor.listen(5)
        puerto = servidor.getsockname()[1]

    redireccion = "http://127.0.0.1:%d" % puerto
    pendiente = {"estado": estado, "verificador": verificador, "redireccion": redireccion}
    guardar("pendiente.json", pendiente)
    url = direccion_de_autorizacion(cid, redireccion, estado, reto)

    print("Abre esta dirección en el navegador, elige la cuenta y el CANAL, y acepta las dos casillas:\n")
    print(url + "\n")
    if manual:
        print("Al aceptar, el navegador acabará en una página que no carga (127.0.0.1). Es lo esperado.")
        print("Copia la dirección completa de la barra del navegador y ejecuta:")
        print('  yt.py conectar --url "LA_DIRECCION"')
        return
    sys.stdout.flush()
    try:
        webbrowser.open(url)
    except Exception:
        pass
    print("Esperando a que autorices en el navegador (hasta %d minutos)…" % (ESPERA // 60))
    sys.stdout.flush()
    try:
        codigo = esperar_codigo(servidor, estado)
    finally:
        servidor.close()
    canjear(codigo, pendiente)


def estado_del_canal():
    datos = llamar("GET", "channels", {"part": "snippet,statistics,contentDetails", "mine": "true"})
    canales = datos.get("items", [])
    if not canales:
        fallo("La cuenta conectada no tiene canal de YouTube. Vuelve a conectar y elige el canal (o la cuenta de marca) correcto.")
    c = canales[0]
    est = c.get("statistics", {})
    mostrar({
        "conectado": True,
        "canal": c["snippet"].get("title"),
        "identificador": c.get("id"),
        "usuario": c["snippet"].get("customUrl"),
        "suscriptores": est.get("subscriberCount"),
        "videos": est.get("videoCount"),
        "visualizaciones": est.get("viewCount"),
        "lista_de_subidas": c.get("contentDetails", {}).get("relatedPlaylists", {}).get("uploads"),
        "credenciales_en": carpeta(),
    })


# ───────────────────────────────── utilidades ────────────────────────────────

def opcion(args, nombre):
    if nombre in args:
        i = args.index(nombre)
        if i + 1 >= len(args):
            fallo("A %s le falta el valor." % nombre)
        valor = args[i + 1]
        del args[i:i + 2]
        return valor
    return None


def parametros_de(args):
    salida = {}
    for a in args:
        if a.startswith("--"):
            continue
        if "=" not in a:
            fallo("No entiendo «%s». Los parámetros van como clave=valor." % a)
        clave, valor = a.split("=", 1)
        salida[clave] = valor
    return salida


def cuerpo_de(args):
    bruto = opcion(args, "--json")
    if bruto is None:
        return None
    if bruto.startswith("@"):
        with open(os.path.expanduser(bruto[1:]), encoding="utf-8") as f:
            bruto = f.read()
    try:
        return json.dumps(json.loads(bruto)).encode()
    except ValueError as e:
        fallo("El JSON del cuerpo no es válido: %s" % e)


def miniatura(args):
    if len(args) != 2:
        fallo("Uso:  yt.py miniatura ID_DEL_VIDEO imagen.jpg")
    video, archivo = args[0], os.path.expanduser(args[1])
    if not os.path.isfile(archivo):
        fallo("No encuentro la imagen %s" % archivo)
    ext = os.path.splitext(archivo)[1].lower()
    tipos = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
    if ext not in tipos:
        fallo("La miniatura tiene que ser JPG o PNG.")
    if os.path.getsize(archivo) > 2 * 1024 * 1024:
        fallo("La imagen pesa más de 2 MB. Expórtala en 1280×720 y por debajo de 2 MB.")
    with open(archivo, "rb") as f:
        datos = f.read()
    mostrar(llamar("POST", "thumbnails/set", {"videoId": video, "uploadType": "media"},
                   datos, tipos[ext], base=SUBIDA))


def texto_de_subtitulos(vtt):
    lineas, ultima = [], None
    for linea in vtt.splitlines():
        linea = linea.strip()
        if not linea or linea.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")):
            continue
        if "-->" in linea or linea.isdigit():
            continue
        linea = re.sub(r"<[^>]+>", "", linea).strip()
        if linea and linea != ultima:
            lineas.append(linea)
            ultima = linea
    return " ".join(lineas)


def transcripcion(args):
    if len(args) != 1:
        fallo("Uso:  yt.py transcripcion ID_DEL_VIDEO   (sólo vídeos del canal conectado; gasta 250 unidades de cuota)")
    pistas = llamar("GET", "captions", {"part": "snippet", "videoId": args[0]}).get("items", [])
    if not pistas:
        fallo("Ese vídeo no tiene subtítulos todavía.")
    # primero las escritas a mano; si no hay, las automáticas
    pistas.sort(key=lambda p: p["snippet"].get("trackKind") in ("asr", "ASR"))
    elegida = pistas[0]
    bruto = llamar("GET", "captions/" + elegida["id"], {"tfmt": "vtt"}, crudo=True)
    mostrar({
        "video": args[0],
        "idioma": elegida["snippet"].get("language"),
        "automaticos": elegida["snippet"].get("trackKind") in ("asr", "ASR"),
        "texto": texto_de_subtitulos(bruto.decode("utf-8", "replace")),
    })


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help", "ayuda"):
        print(__doc__.strip())
        return
    orden, resto = args[0], args[1:]
    if orden == "conectar":
        conectar(resto)
    elif orden == "estado":
        estado_del_canal()
    elif orden in ("get", "post", "put"):
        if not resto:
            fallo("Falta el recurso. Ejemplo:  yt.py get channels part=snippet mine=true")
        recurso, resto = resto[0], resto[1:]
        cuerpo = cuerpo_de(resto)
        if orden == "get" and cuerpo is not None:
            fallo("Una lectura (get) no lleva --json.")
        if orden != "get" and cuerpo is None:
            cuerpo = b""  # un POST sin cuerpo (moderar comentarios) necesita longitud cero
        mostrar(llamar(orden.upper(), recurso, parametros_de(resto), cuerpo))
    elif orden == "miniatura":
        miniatura(resto)
    elif orden == "transcripcion":
        transcripcion(resto)
    else:
        fallo("No conozco la orden «%s». Ejecuta  yt.py ayuda." % orden)


if __name__ == "__main__":
    main()
