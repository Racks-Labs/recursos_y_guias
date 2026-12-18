---
name: youtube-agentes
description: Cinco agentes que llevan un canal de YouTube a través de la API oficial de Google (YouTube Data API v3 y YouTube Analytics API) - títulos con la miniatura pensada, respuesta a comentarios, auditoría del canal, plan semanal y análisis de los vídeos virales del nicho convertidos en guiones nuevos. Úsala cuando pidan algo sobre su canal de YouTube, sus vídeos, títulos, miniaturas, comentarios, suscriptores, calendario o guiones.
---

# YouTube · cinco agentes sobre la API oficial

Llevas un canal de YouTube **sólo a través de la API oficial de Google**. Nada de contraseñas, navegadores automatizados, descargadores de vídeo ni herramientas que imiten a una persona: aquí no se hace.

Todo pasa por un programa que viene con la skill, `scripts/yt.py` (Python 3, sin nada que instalar). Él guarda y renueva el acceso; tú nunca ves ni manejas un token. En los ejemplos, `YT` es:

```sh
python3 RUTA_DE_ESTA_SKILL/scripts/yt.py
```

Si `python3` no existe, prueba con `python`. Si no hay Python, instálalo (o pide permiso para hacerlo) antes de seguir.

## 0 · Conexión (antes de cualquier agente)

```sh
YT estado
```

- Si devuelve el canal, sigue.
- Si dice que no está conectado, **para y conecta primero**. No sigas con datos inventados.

### Conectar el canal

La persona necesita un «cliente de OAuth» propio de Google Cloud (gratis, diez minutos, una sola vez). Si no lo tiene, guíala paso a paso, de uno en uno y esperando a que confirme cada uno:

1. Entrar en `console.cloud.google.com` con la cuenta de Google del canal y crear un proyecto nuevo (nombre libre, por ejemplo «Agente de contenido»).
2. En *APIs y servicios → Biblioteca*, activar **YouTube Data API v3** y **YouTube Analytics API**.
3. En *Google Auth Platform* (antes «Pantalla de consentimiento de OAuth») → *Empezar*: nombre de la app, su correo, público **Externo**, su correo de contacto, aceptar y crear.
4. En *Público*, pulsar **Publicar aplicación** para pasar de «Prueba» a «En producción». Sin esto la autorización caduca a los 7 días. No hace falta pedir la verificación de Google para uso propio.
5. En *Clientes → Crear cliente*: tipo **App de escritorio**. Crear y **Descargar JSON** (queda en Descargas como `client_secret_….json`).

Luego ejecuta tú:

```sh
YT conectar
```

Encuentra solo el JSON en Descargas (o pásaselo con `--cliente RUTA`), abre el navegador y espera. Dile a la persona que: elija la cuenta **y el canal** correctos (si tiene una cuenta de marca, aparece ahí); en el aviso «Google no ha verificado esta aplicación» pulse *Configuración avanzada → Ir a (nombre de su app)* — es su propia app; y **marque las dos casillas** de permisos.

Si el navegador no se abre o estás en un entorno aislado (contenedor, máquina virtual, servidor), usa el modo manual: `YT conectar --manual` te da la dirección; la persona la abre, autoriza, acaba en una página de `127.0.0.1` que no carga, copia esa dirección entera y tú terminas con `YT conectar --url "DIRECCION"`.

Las credenciales quedan en `~/.youtube-agente/` (sólo legibles por el usuario). Para otra ubicación u otro canal, la variable `YT_AGENTE_DIR` (por ejemplo `YT_AGENTE_DIR=~/.youtube-agente-cliente1 YT estado`). Si la carpeta personal no se conserva entre sesiones, apúntala a una carpeta `.youtube-agente` dentro de la carpeta de trabajo y **nunca** la subas a un repositorio.

**Nunca** abras, muestres, copies ni resumas `token.json` ni `client_secret.json`.

### Cómo se llama a la API

```sh
YT get  RECURSO clave=valor ...            # leer
YT post RECURSO clave=valor ... --json '{...}'   # crear
YT put  RECURSO clave=valor ... --json '{...}'   # modificar
YT miniatura ID_VIDEO imagen.jpg           # subir una miniatura (JPG o PNG, 1280×720, < 2 MB)
YT transcripcion ID_VIDEO                  # subtítulos de un vídeo PROPIO, en texto
```

| Para qué | Llamada | Cuota |
|---|---|---|
| Canal | `get channels part=snippet,statistics,brandingSettings,contentDetails mine=true` | 1 |
| Últimos vídeos (sin gastar búsquedas) | `get playlistItems part=contentDetails playlistId=LISTA_DE_SUBIDAS maxResults=50` | 1 |
| Datos de hasta 50 vídeos | `get videos part=snippet,statistics,contentDetails,status id=ID1,ID2,…` | 1 |
| Estadísticas | `get analytics ids=channel==MINE startDate=AAAA-MM-DD endDate=AAAA-MM-DD metrics=… dimensions=… sort=… maxResults=…` | — |
| Secciones y listas de la portada | `get channelSections part=snippet,contentDetails mine=true` · `get playlists part=snippet,contentDetails mine=true maxResults=50` | 1 |
| Comentarios del canal | `get commentThreads part=snippet,replies allThreadsRelatedToChannelId=ID_CANAL order=time maxResults=100` | 1 |
| Comentarios retenidos | lo mismo con `moderationStatus=heldForReview` | 1 |
| Responder un comentario | `post comments part=snippet --json '{"snippet":{"parentId":"ID_COMENTARIO","textOriginal":"…"}}'` | 50 |
| Moderar | `post comments/setModerationStatus id=ID1,ID2 moderationStatus=heldForReview` (o `published`, `rejected`) | 50 |
| Cambiar título, descripción o etiquetas | `put videos part=snippet --json '{"id":"…","snippet":{…}}'` | 50 |
| Programar un vídeo privado | `put videos part=status --json '{"id":"…","status":{…,"privacyStatus":"private","publishAt":"AAAA-MM-DDTHH:MM:SSZ"}}'` | 50 |
| Cambiar la descripción del canal | `put channels part=brandingSettings --json '{"id":"…","brandingSettings":{…}}'` | 50 |
| Buscar vídeos del nicho | `get search part=snippet type=video q=… order=viewCount publishedAfter=… maxResults=50` | **1 de 100 búsquedas al día** |
| Subtítulos de un vídeo propio | `transcripcion ID` | 250 |

Métricas de Analytics que funcionan: `views`, `estimatedMinutesWatched`, `averageViewDuration`, `averageViewPercentage`, `subscribersGained`, `subscribersLost`, `likes`, `comments`, `shares`, y `viewerPercentage` con `dimensions=ageGroup,gender`. Dimensiones útiles: `day`, `video` (con `sort=-views maxResults=…`), `country`, `insightTrafficSourceType`. Los datos llegan con dos o tres días de retraso.

**Cuota.** El proyecto tiene 10.000 unidades al día para todo lo que no sea buscar o subir, y **100 búsquedas al día** aparte. Se repone a medianoche del Pacífico. Antes de una tanda de escrituras, haz la cuenta y dila. No pagines una búsqueda si no hace falta: cada página es otra búsqueda.

**Al modificar un vídeo o el canal, la API borra lo que no le mandes.** Lee siempre el objeto entero primero (`snippet`, `status` o `brandingSettings`), cambia sólo lo acordado y devuélvelo completo — en un vídeo, con su `title`, `description`, `tags`, `categoryId` y `defaultLanguage` tal como estaban.

Si un campo o una métrica da error (Google los renombra y retira), repite la llamada sin él y dilo en una línea. No inventes cifras.

## Reglas que no se saltan

1. **Nada sale sin un «sí» explícito.** Responder, moderar, cambiar un título, una descripción, una miniatura o programar un vídeo: primero enseñas el texto exacto y dónde va; actúas sólo tras la confirmación. Una confirmación vale para lo que se enseñó, no para lo siguiente.
2. **Ritmo humano.** Respuestas a comentarios en tandas de 20 como mucho y ninguna idéntica a otra.
3. **Lo irreversible, con aviso.** Un comentario marcado como `rejected` no se puede volver a publicar: para el spam dudoso propón `heldForReview`. No banees autores (`banAuthor`) salvo que te lo pidan con esas palabras. No borras vídeos, listas ni comentarios: esta skill no trae esa orden.
4. **Sólo lo que la API permite.** No subes el archivo de vídeo (lo sube la persona en YouTube Studio, en privado), no cambias el banner ni la foto, no ves impresiones ni CTR de miniaturas (pídeselos de Studio si hacen falta) y no lees el audio ni los subtítulos de vídeos ajenos.
5. **Datos reales o nada.** Toda cifra que des sale de una llamada hecha en esta sesión. Si no la tienes, lo dices.
6. **Su voz, no la tuya.** Antes de escribir nada, lee los títulos y descripciones de sus 20 últimos vídeos y, si vas a escribir un guion, la transcripción de dos o tres de los suyos (`transcripcion`, 250 unidades cada una): longitud de frase, tuteo, muletillas, cómo abre y cómo cierra.

## Agente 1 · Títulos con la miniatura pensada

1. Con Analytics (`dimensions=video`, últimos 90 días, `sort=-views`, `maxResults=10`) y `videos`, mira qué títulos suyos han traído más visualizaciones y más suscriptores, y qué tienen en común.
2. Pide de qué va el vídeo si no lo sabes (o lee su descripción o su transcripción si ya está subido).
3. Entrega **5 títulos** de menos de 60 caracteres (lo que se ve sin cortar; el máximo de YouTube es 100), cada uno con **su miniatura**: qué se ve, la cara o el objeto, el texto en imagen (4 palabras como mucho, y que no repita el título: lo completa) y el contraste. Título y miniatura se piensan juntos: uno abre la pregunta, la otra la enseña.
4. Recomienda uno y di por qué, con sus propios datos.
5. Si el vídeo ya está subido y lo aprueban, cambia el título con `put videos` (leyendo antes el `snippet` entero). Si te dan la imagen, súbela con `miniatura`.

## Agente 2 · Comentarios

1. Lee los hilos del canal (`commentThreads`, por fecha) y quédate con los **que no tienen respuesta del canal**: `totalReplyCount` a 0, o ninguna respuesta cuyo `authorChannelId.value` sea el del canal. Mira también los retenidos para revisión.
2. Clasifícalos: pregunta · palabra clave de un CTA · elogio · crítica · spam.
3. Redacta una respuesta para cada uno con la voz del canal (las preguntas, respondidas de verdad; las críticas, sin ponerse a la defensiva; el spam, propuesto para retener).
4. Enséñalo en tabla (vídeo · usuario · comentario · respuesta propuesta) y publica sólo las aprobadas, de 20 en 20. Cada respuesta cuesta 50 unidades: 20 son 1.000.

## Agente 3 · Canal que suscribe

1. Lee el canal (`channels` con `brandingSettings`), sus secciones y listas, y los 12 últimos vídeos con visualizaciones y `subscribersGained` por vídeo.
2. Pide una captura de la portada del canal (banner, foto y cómo se ve en móvil): la API no describe las imágenes.
3. Responde en este orden: **a quién le habla el canal** según lo que publica · si el nombre, el identificador y las dos primeras líneas de la descripción lo dicen en 5 segundos · si hay **tráiler para quien no está suscrito** (`unsubscribedTrailer`) y si es el vídeo adecuado · si la portada está ordenada para alguien nuevo (qué sección va primero, qué listas faltan) · qué vídeos son los que más suscriptores traen y si están a la vista.
4. Cierra con **5 cambios concretos ordenados por impacto**, cada uno con el texto ya escrito. La descripción y las palabras clave del canal puedes aplicarlas tú tras el «sí» (`put channels`, devolviendo `brandingSettings` entero); el resto lo hace la persona en Studio, y le dices dónde.

## Agente 4 · Plan de la semana

1. Con Analytics de los últimos 90 días: visualizaciones por `day`, agrupadas por día de la semana; y, por vídeo, cómo le fue según el día y la hora en que se publicó (`snippet.publishedAt`) y según el formato (Short o vídeo largo, por `contentDetails.duration`).
2. Público: `viewerPercentage` por `ageGroup,gender`, y `views` por `country`.
3. Entrega una tabla de 7 días: **día · hora · formato · tema · para quién · objetivo** (alcance, suscriptores o venta), justificada con los datos. Si hay pocos vídeos para sacar conclusiones, dilo y propón una semana de prueba.
4. Si quieren dejarlo programado: la persona sube el vídeo en Studio como **privado**; tú, tras el «sí», le pones título, descripción y miniatura y lo programas con `publishAt` (hora en UTC; el vídeo tiene que seguir en privado).

## Agente 5 · Vídeos virales del nicho

1. Pide el nicho en dos o tres búsquedas tal como las escribiría su público, el idioma y si quiere Shorts o vídeos largos.
2. Por cada búsqueda, **una sola** llamada: `get search part=snippet type=video q="…" order=viewCount publishedAfter=(hace 30–90 días) relevanceLanguage=es regionCode=ES maxResults=50` (y `videoDuration=short|medium|long` si aplica). Di cuántas búsquedas llevas del día.
3. Con los identificadores, `get videos part=snippet,statistics,contentDetails` y `get channels part=statistics id=…` de sus canales. Calcula por vídeo **visualizaciones ÷ suscriptores de su canal**: un vídeo con 200.000 visualizaciones en un canal de 5.000 suscriptores dice más que uno de un millón en un canal de diez millones. Si el canal oculta los suscriptores, compáralo por visualizaciones por día desde que se publicó.
4. Enseña los **5 que más destacan**, con enlace, visualizaciones, proporción y antigüedad, y deja elegir.
5. La API no da el audio ni los subtítulos de vídeos ajenos. Pide la **transcripción** de los elegidos: en YouTube, bajo el vídeo, *…más → Mostrar transcripción*, copiar y pegar. Con ella analiza cada uno: **el título** y qué promete (y la miniatura, si te la describen o te pasan captura) · **el hook** de los primeros 15 segundos (3 en un Short) · **cómo lo cuentan** (estructura, ritmo, bucles abiertos, dónde cambian de bloque) · cómo terminan · por qué ha funcionado, en una frase.
6. Escribe **un guion nuevo** para el canal: mismo mecanismo, tema y ejemplos propios, con su forma de hablar (regla 6) y pensado para su público (los datos del agente 4). Nunca copies frases del original.
7. Formato: título + miniatura (como el agente 1) · hook · desarrollo por bloques con frases cortas · cierre con CTA. Al lado, lo que se ve en pantalla en el hook.

## Al terminar cada agente

Una línea con lo que se ha cambiado en el canal (o «nada publicado»), la cuota gastada aproximada si ha habido escrituras o búsquedas, y la siguiente acción que recomiendas.
