---
name: reel-animado-automatico
description: "Crea de principio a fin un reel, short o vídeo de YouTube animado, con voz, subtítulos palabra a palabra y gráficos, a partir de un tema o un guion, sin cámara ni editor. Usa Edge TTS, Whisper, HyperFrames y FFmpeg. Úsala cuando el usuario pida un vídeo animado, un reel sin cara o automatizar vídeos."
---

# Reel animado automático

El usuario da un tema. Tú entregas `final.mp4`, listo para publicar. El trabajo técnico lo hace `scripts/reel.py`: no escribas la animación a mano ni montes otro sistema.

| Pieza | Quién la hace |
|---|---|
| Guion | Tú, con la skill `guion-reel-8-piezas` |
| Voz | Edge TTS, o la voz grabada del usuario |
| Segundo exacto de cada palabra | Whisper |
| Animación y exportación | HyperFrames |
| Volumen final | FFmpeg |

En las órdenes, `SKILL` es la carpeta de este archivo. En Windows usa `py` si no existe `python3`.

## Paso 0: comprobar la instalación (solo la primera vez)

```
python3 SKILL/scripts/reel.py comprobar
```

Si falta algo, el propio script dice cómo se instala en cada sistema. Pide permiso al usuario y hazlo tú; no le mandes a la terminal. Edge TTS, Whisper y HyperFrames se descargan solos en el primer vídeo: Whisper baja un modelo de unos 490 MB, una única vez. Avísale de que ese primer vídeo tarda más.

## Paso 1: preguntar lo justo

En un solo mensaje, y solo lo que falte:
1. **Tema**, y qué se lleva quien lo vea.
2. **Formato**: `reel` (vertical: Reels, Shorts y TikTok) o `youtube` (horizontal).
3. **Marca**: usuario (`@…`) y color. Si no tiene color, usa `#ffd400`.
4. **CTA**: qué tiene que hacer quien llegue al final.

Si dice «hazlo tú», elige tú y cuéntaselo en una línea.

## Paso 2: el guion

Escríbelo con `guion-reel-8-piezas`. Para un reel, entre 80 y 160 palabras. Si das cifras, precios o funciones de una herramienta, verifícalos antes. No inventes datos ni testimonios.

Enséñale el guion y espera su visto bueno, salvo que haya pedido que no pares.

## Paso 3: convertir el guion en escenas

```
python3 SKILL/scripts/reel.py nuevo CARPETA
```

Crea `CARPETA/reel.json` con un ejemplo que funciona. Sustitúyelo por el del usuario. La voz lee los `dice` seguidos, en orden, así que **la suma de los `dice` es el guion completo, sin quitar ni repetir una frase**.

### Ajustes

| Campo | Valor |
|---|---|
| `formato` | `reel` o `youtube` |
| `voz` | `es-ES-AlvaroNeural`, `es-ES-ElviraNeural`, `es-ES-XimenaNeural`, `es-MX-JorgeNeural`, `es-MX-DaliaNeural`… o `propia` |
| `ritmo` | Velocidad de la voz: `+10%` |
| `acento` | Color de marca, `#ffd400` |
| `firma` | `@usuario`, o vacío |
| `musica` | Archivo dentro de la carpeta, o vacío. El script le baja el volumen y la repite si es corta |
| `idioma` | `es` por defecto. Cámbialo si la voz habla otro idioma |

Con `"voz": "propia"`, el usuario graba el guion con el móvil y deja el audio en la carpeta como `mi-voz.mp3`, `.m4a`, `.wav` u `.ogg`. Todo lo demás funciona igual.

### Tipos de escena

Todas llevan `tipo` y `dice`. `cuando` es opcional: la palabra exacta del `dice` en la que entra ese elemento.

| Tipo | Para qué | Campos |
|---|---|---|
| `gancho` | Primera escena. Se lee entera desde el primer fotograma | `texto` |
| `titular` | Una idea, un giro o un bucle abierto | `texto` |
| `dato` | Una cifra que cuenta sola | `valor` (número), `texto`, `desde`, `prefijo`, `sufijo` |
| `lista` | Cosas sin orden | `items`: `[{"texto","cuando"}]`, `titulo` |
| `pasos` | Un proceso, con números | Igual que `lista` |
| `compara` | Antes y después, mal y bien | `izquierda` y `derecha`: `{"titulo","texto","cuando"}` |
| `ventana` | Un prompt o un chat que se escribe solo | `texto`, `respuesta`, `titulo` |
| `imagen` | Foto, logo o clip de la carpeta | `archivo`, `texto`, `ajuste: "entera"` para no recortar |
| `cta` | Última escena | `palabra`, `antes`, `despues`, `cuando` |

En `texto` de `gancho` y `titular`, lo que va *entre asteriscos* sale resaltado. `fondo` (`claro`, `oscuro` o `acento`) es opcional: si no lo pones, alterna solo.

### Cómo repartir las 8 piezas

| Pieza | Escenas |
|---|---|
| Gancho | 1 `gancho` |
| Introducción | 1 `titular` |
| Cuerpos 1, 2 y 3 | 1 o 2 cada uno: `dato`, `pasos`, `lista`, `compara`, `ventana`, `imagen` |
| Bucles 1 y 2 | 1 `titular` cada uno |
| CTA | 1 `cta` |

### Reglas que hacen que parezca editado a mano

- **Una idea por escena, de 2 a 5 segundos** (6 a 14 palabras en `dice`). Si pasa de 7 segundos, el script avisa: divídela.
- **El texto en pantalla resume, no copia.** Los subtítulos ya dicen la frase entera. Titulares de 3 a 7 palabras.
- **Un solo resaltado por titular**, en la palabra que importa.
- **No repitas el mismo tipo dos veces seguidas.**
- Si nombras una marca, usa su logo oficial en SVG con `imagen`. Descárgalo de su web o su kit de prensa. Si no lo encuentras, dilo: no lo dibujes.
- Escribe en `dice` las cifras y siglas como quieras que se lean en el subtítulo.

## Paso 4: hacer el vídeo

```
python3 SKILL/scripts/reel.py validar CARPETA
python3 SKILL/scripts/reel.py hacer CARPETA --borrador
```

Si `validar` da un error, corrige lo que dice y repite.

**Abre `revision.jpg` y míralo tú** antes de avisar al usuario: una captura por escena. Comprueba que ningún texto se sale o se pisa, que las cifras son correctas y que el gancho se entiende sin sonido. Corrige y repite. Cuando esté bien, exporta sin `--borrador`:

```
python3 SKILL/scripts/reel.py hacer CARPETA
```

## Paso 5: entregar

- La ruta de `final.mp4` y su duración.
- Un texto para la publicación y la portada: el primer fotograma ya sirve.
- Qué revisar a oído: nombres propios y siglas. Si la voz pronuncia mal una palabra, cambia la frase o usa la voz del usuario.
- **No publiques nada** sin que el usuario lo confirme.

Para cambiar algo, edita `reel.json` y repite el paso 4: el vídeo se rehace entero y los tiempos se recalculan.

## Vídeos largos de YouTube

Haz una carpeta por capítulo, de 1 a 2 minutos cada una, con la misma voz, `acento` y `firma`. Un fallo solo obliga a repetir ese capítulo. Al final, escribe `lista.txt` con una línea `file 'ruta/final.mp4'` por capítulo y únelos:

```
ffmpeg -f concat -safe 0 -i lista.txt -c copy video-completo.mp4
```

## Si el usuario sale a cámara

Esta skill no edita vídeo grabado. Usa `edicion-reel-hyperframes-edits`.

## Lo que hay que decirle al usuario

- **Edge TTS no es un servicio oficial para terceros**: usa las voces de lectura en voz alta de Microsoft Edge, y no hay un permiso público claro para uso comercial. Para anuncios, clientes o vídeos monetizados, recomiéndale su propia voz o un servicio de voz con licencia. Puede dejar de funcionar si Microsoft lo cambia.
- La música tiene que ser suya o con licencia. Si va a publicar en Instagram, es más seguro añadirla desde la app.

## Si algo falla

| Síntoma | Qué hacer |
|---|---|
| Falla Edge TTS | Comprueba internet y el nombre de la voz. Si persiste, borra `~/.reel-animado` y repite: se instala la última versión |
| «La voz y el guion solo coinciden en un…» | La grabación no es de ese guion, o `idioma` está mal |
| «La voz no dice «…» en esa escena» | `cuando` tiene que ser una palabra literal de ese `dice` |
| La exportación va lenta | Usa `--borrador` hasta que esté aprobado y cierra otros programas |
