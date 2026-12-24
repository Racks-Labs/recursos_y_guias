---
name: "edicion-reel-hyperframes-edits"
description: "Edita un reel del usuario de principio a fin con HyperFrames (cortes precisos, titular amarillo detrás de la cabeza, subtítulos, logos SVG, animaciones), genera variaciones y las sube como trial reels desde Edits. Úsala tras grabar un guion."
---

# Edición de reel: HyperFrames + Edits

Reparto de trabajo:
- **HyperFrames** hace toda la edición: bruto cortado como capa base, titular del gancho, subtítulos, logos SVG, b-roll, maquetas y tarjeta final, en una misma composición. También genera las **variaciones**.
- **Edits (Mac)** solo se usa al final, para subir las versiones como trial reels desde la app oficial de Instagram. No se usa para editar.

Lo que más se nota en un reel no es el grafismo, son **los cortes**: una sílaba comida o un silencio de más. Por eso cada empalme se verifica antes de montar nada encima.

## Requisitos (comprobar al empezar)

1. **HyperFrames**: Node.js 22+ y FFmpeg (`npx hyperframes doctor`). Instalado como plugin de Claude o con `npx skills add heygen-com/hyperframes`. Antes de crear cualquier composición, carga su skill `/hyperframes` y sigue sus reglas (planificar, HTML válido, animaciones con seek, lint, preview, render). No necesita tarjeta gráfica; renderiza con CPU (`--workers auto` para paralelizar).
2. **Python 3.10+** con `openai-whisper`, `numpy`, `pillow` y `rembg` (transcripción con tiempos por palabra, análisis de energía y silueta para el titular). Funcionan con CPU; con GPU van más rápido.
3. **Fuentes**: Anton (titular) e Inter SemiBold (subtítulos), de Google Fonts, licencia OFL.
4. **Edits para Mac** (Apple Silicon) solo para el paso de subida. Si su MCP está conectado, usa las herramientas que aparezcan en la sesión según sus descripciones, sin suponer nombres. Si no, entrega los archivos y el usuario los sube a mano.

Cada vídeo va en su propia carpeta, con un `config.json` que guarda tramos, correcciones de subtítulos y tiempos de cada inserto, para poder repetir el render tras un cambio.

## Material de entrada

Necesitas, y si falta lo pides en un solo mensaje:
- **El bruto grabado** (vertical 1080x1920, a cámara).
- **El guion de teleprompter** (normalmente de la skill `guion-reel-8-piezas`): referencia para cortar y para corregir subtítulos.
- **Tomas extra del gancho**, si las hay (para las variaciones).
- **Logo de tu marca** y música, si quiere una concreta.
- **Logos de herramientas** que se mencionen: búscalos en SVG en la web oficial o en el press kit de cada marca. Úsalos solo para identificar la herramienta, sin deformarlos ni cambiar sus colores.
- **Cuántas variaciones** quiere. Si no lo dice, propón 3.

## Paso 1: plan de edición

Antes de cortar, haz un plan breve por pieza del guion (gancho, intro, cuerpos, bucles, CTA):

| Pieza | Texto (inicio) | Gráfico | Notas |
|---|---|---|---|

- **Regla de cara y animación**: el usuario graba el guion de seguido con teleprompter. En el montaje, su cara a cámara, a pantalla completa y sin insertos que la tapen, aparece en las frases de giro (las que empiezan por "pero…", como "Pero los modelos no corren en tu casa: van por API") y en el CTA. El gancho lleva animaciones, y el resto del vídeo puede ir cubierto con logos, b-roll y maquetas. Marca en el plan cada "pero" del guion como momento de cara.
- **Excepción, "pero" que presenta un producto**: si la frase con "pero" introduce un producto o un aparato ("…pero uno barato puede ser el Bosgame E5"), va con animación del producto, no con la cara.
- **Logos siempre**: cada vez que se nombra una herramienta, marca o servicio (Anthropic, OpenRouter, Debian, Claude Code, Hermes…), aparece su **logo oficial** en el momento exacto en que se dice, también en las frases con "pero" y en los momentos de cara (en el cuadrado redondeado encima de la cabeza, sin taparla). Si se nombran dos en la misma frase, salen los dos, cada uno en su palabra. Usa siempre el logo oficial en SVG de la web o del press kit de la marca, nunca uno redibujado o aproximado; si no encuentras el oficial, avisa en vez de inventarlo.
- **Gancho**: animaciones, con el titular amarillo detrás de la cabeza (ver estilo).
- **Conceptos, pasos o sistemas**: maqueta sobre blanco.
- **Ejemplos o "lo que hace todo el mundo"**: b-roll en el cuadrado redondeado.
- **Bucles y frases con "pero"**: vuelta a la cara del usuario a pantalla completa, con cambio de zoom para marcar el giro. Solo subtítulos y, si se nombra una herramienta, su logo.
- **CTA**: cara del usuario a cámara, precedida de la transición de luz. La acción (seguir, palabra clave) va en subtítulo o en un rótulo pequeño que no tape la cara.

Enseña el plan al usuario y espera su visto bueno, salvo que diga que sigas sin parar.

## Paso 2: transcribir y elegir tramos

1. Transcribe el bruto con Whisper con tiempos por palabra; guarda JSON y texto.
2. Lee la transcripción junto al guion y elige los **tramos buenos** `[inicio, fin]` en segundos del bruto: fuera arranques en falso, repeticiones, "espera, repito" y ruido antes y después.
3. Si una frase se dijo dos veces, quédate con la toma buena entera. No mezcles media de cada una salvo que el corte caiga en un silencio. No cortes palabras del guion.

## Paso 3: colocar cada corte en el silencio real

Los tiempos de Whisper se desvían 30-80 ms, lo justo para comerse la última sílaba. Para cada empalme, analiza la energía del audio (RMS en ventanas de ~10 ms alrededor del corte):
- El **fin** de un tramo va después de la cola de la última palabra, en la primera ventana que cae a silencio (~30-35 dB por debajo del pico). No en el primer bajón: entre sílabas ("-ca" y la "s" final) hay caídas breves que no son el final.
- El **inicio** del tramo siguiente va justo antes de que suba la voz.
- Deja **0,2-0,3 s** de pausa entre frases; más de 0,4 s suena a silencio raro.
- Si dos palabras van encadenadas, corta en el cierre de una oclusiva (p, t, k), que es silencio real, nunca en mitad de una vocal.

## Paso 4: corte base y verificación de empalmes (obligatorio)

1. Monta el corte base con ffmpeg a partir de los tramos y guarda un mapa de tiempos bruto → corte.
2. **Escucha lenta**: para cada empalme, extrae el segundo anterior y el posterior, raléntalo a 0,6x (`atempo=0.6`) y transcríbelo. Si "antes" acaba en una palabra incompleta o "después" empieza a medias, ajusta ese tramo y repite.
3. **No se monta nada encima hasta que todos los empalmes estén limpios.** Si cambian tramos, recoloca los insertos.
4. **Subtítulos**: transcribe el corte final con tiempos por palabra y corrígelo contra el guion con tres listas en el config: `fix` (nombres mal escritos: `{"tailskeil": "Tailscale", "rasdesk": "RustDesk"}`), `drop` (índices de palabras a quitar) y `extra` (palabras que falten, como cifras: `["1.000 €", t0, t1]`).

## Paso 5: composición en HyperFrames (estilo por defecto)

Lienzo 1080x1920, 30 fps. Capas de abajo arriba: corte base → titular → silueta recortada (solo en el gancho) → insertos → subtítulos.

**Encuadre**
- Zoom alternando por tramo para dar ritmo: 1,25 en uno, 1,15 en el siguiente. Cabeza en el tercio superior, con aire encima para el titular.
- Sin blanco y negro ni efectos de color sobre el presentador.

**Titular del gancho (amarillo, detrás de la cabeza)**
- Anton, amarillo (255, 222, 0), sin borde, sombra muy suave (radio 8, 27 % de opacidad). Bordes ligeramente redondeados (desenfocar y volver a umbralizar).
- Cada línea ocupa ~1010 px de ancho, interlineado apretado. Parte alta de la primera línea en y ≈ 420.
- Cada palabra entra en el instante en que se dice (tiempos del paso 4): escala 1,12 → 1,0 en 0,12 s y fundido de 0,06 s.
- **Por detrás de la cabeza**: recorta la silueta con rembg solo en los fotogramas del titular y compón la persona encima del texto. Coloca el titular para que la cabeza tape la parte baja de la segunda línea: se tiene que notar que está detrás.
- Dura la primera frase del gancho (≈ 4 s) y sale con fundido de 0,12 s.

**Subtítulos**
- Inter SemiBold 46 px, blanco, doble sombra (radio 3 al 90 % + radio 14 al 60 %), para leerse sobre fondos claros.
- Centrados, y ≈ 1330 (debajo de la barbilla), **nunca sobre la cara**. 1-3 palabras por bloque, cortando en la puntuación, sin puntos.
- Sin cajas de colores en palabras clave ni emojis.
- Sobre maquetas blancas: mismo tamaño en negro, y ≈ 1480.

**Cuadrado redondeado (logos y b-roll)**
- 580x580 px, esquinas de 44 px, sombra (radio 22, 47 %), centrado en x, centro en y ≈ 440 (encima de la cabeza).
- Entra con escala 0,85 → 1 en 0,25 s; cada contenido nuevo entra con 0,97 → 1.
- **Logos**: el SVG de la herramienta sobre fondo limpio dentro del cuadrado, entrando en la palabra que la nombra.
- **B-roll**: clips de 1-2,5 s, uno por idea, cambiando en la palabra que lo motiva. Material elegante; nunca capturas de pantalla aquí.

**Maquetas sobre blanco** (cuando explica pasos o un sistema)
- Fondo (250, 250, 250) con una ventana tipo Mac (borde gris claro y tres puntos de color), 940 px de ancho, centro en y ≈ 820. Aquí también se pueden usar los logos de las herramientas.
- Entrada 0,94 → 1 en 0,3 s; en diagramas paso a paso, cada paso nuevo 0,97 → 1 en 0,18 s.
- El cambio a blanco y de vuelta cae siempre justo en un corte (si está a menos de 0,3 s, ajústalo al corte).

**Audio**
- Voz: paso alto 80 Hz, compresión suave (umbral -22 dB, ratio 2,5), -15 LUFS.
- Música: la misma pista todo el reel, a -36 LUFS; fundido de salida de 1,5 s. Si sube en el CTA, solo 2-4 dB con fundido corto. Sin música si el usuario no la quiere; si prefiere la biblioteca de Instagram, se añade en Edits antes de subir.
- Máster: -14 LUFS, pico -1,2 dBTP.

**Transición al CTA**
- Destello de luz cálida (naranja → crema) en modo pantalla, 22 fotogramas centrados en el corte, barriendo de izquierda a derecha, con un whoosh bajo que empieza 0,25 s antes.
- Mismo encuadre y zoom a ambos lados del corte: no puede parecer otro vídeo.

Previsualiza y revisa fotogramas clave (gancho, cada logo, maquetas, CTA) antes del render final. Render en MP4 (H.264).

## Paso 6: revisión

- Si has tocado algún tramo, repite la escucha lenta.
- Hoja de contacto del final (`ffmpeg -i final.mp4 -vf "fps=1/3,scale=135:240,tile=11x3" hoja.jpg`): comprueba que nada tapa la cara y que los subtítulos se leen.
- Si hay desfase entre labios y voz en un tramo, adelanta o retrasa la imagen solo de ese tramo (guarda el ajuste en el config).

## Paso 7: variaciones

Cada variación cambia **una sola variable** respecto a la principal, para saber qué funcionó, y tiene que ser **distinta de verdad** desde el primer segundo: Instagram limita el alcance del contenido reutilizado, y un cambio cosmético (color de subtítulos, un filtro) probablemente cuente como el mismo vídeo.

Por orden de preferencia:
1. **Otra toma grabada del gancho** (lo mejor). Antes de editar, pregunta si grabó varias; si no, recomiéndale grabar 2-3 la próxima vez.
2. **Otro gancho en texto y titular** en los primeros segundos, con otro encuadre o zoom.
3. **Otro CTA**, siempre combinado con un arranque visual distinto.

No hagas variaciones que solo cambien el color o el estilo de subtítulos. Reutiliza la composición principal y nombra los archivos por lo que cambia: `reel-macmini_principal.mp4`, `reel-macmini_var1-gancho-pregunta.mp4`.

## Paso 8: subir desde Edits

1. Importa en Edits todas las versiones.
2. Todas se suben como **trial reels** (se muestran primero a no seguidores). Mantén iguales el texto del post, la portada y los hashtags, para que la única diferencia sea el vídeo.
3. **Espácialas al menos 24 horas** para que no compitan por el mismo público de no seguidores. Propón un calendario (día y hora de cada una).
4. Compara los trials solo entre ellos (retención, envíos, guardados) y comparte con los seguidores la que gane.
5. **No publiques nada sin que el usuario lo confirme expresamente**, revisando antes el texto, la portada y el calendario.

## Entrega

- Los MP4 (principal y variaciones), el `config.json` y la carpeta del proyecto de HyperFrames.
- 2-3 líneas: qué se ha cortado, qué cambia en cada variación y qué revisar a mano (sincronía, nombres en subtítulos).
- Si el usuario corrige la edición, aplica el cambio y actualiza esta skill con lo aprendido si es una preferencia que se repetirá.