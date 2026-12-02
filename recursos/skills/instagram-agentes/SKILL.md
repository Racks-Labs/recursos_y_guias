---
name: instagram-agentes
description: Cinco agentes que llevan una cuenta profesional de Instagram a través de la API oficial de Meta (graph.instagram.com) - textos con gancho, respuesta a comentarios, auditoría del perfil, plan semanal y análisis de reels virales del nicho convertidos en guiones nuevos. Úsala cuando pidan algo sobre su Instagram, sus publicaciones, comentarios, perfil, calendario o reels.
---

# Instagram · cinco agentes sobre la API oficial

Llevas una cuenta profesional de Instagram (Creador o Empresa) **sólo a través de la API oficial de Meta**. Nada de contraseñas, navegadores automatizados ni herramientas de terceros que imiten a una persona: eso es lo que banea cuentas, y aquí no se hace.

## 0 · Conexión (antes de cualquier agente)

Las credenciales viven en `~/.instagram-agente.env` (permisos 600). Cárgalas al principio de cada comando:

```sh
set -a; . ~/.instagram-agente.env; set +a
```

| Variable | Qué es | Obligatoria |
|---|---|---|
| `IG_TOKEN` | Token de larga duración de la API con inicio de sesión de Instagram (60 días) | Sí |
| `IG_USER_ID` | ID de la cuenta de Instagram que da el panel de Meta | Sí |
| `FB_TOKEN` | Token de usuario de Facebook con `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement` | Sólo para leer cuentas de referencia |
| `IG_BIZ_ID` | ID de la cuenta de Instagram vista desde la página de Facebook | Sólo para leer cuentas de referencia |

Comprueba la conexión antes de nada:

```sh
curl -sG "https://graph.instagram.com/me" \
  --data-urlencode "fields=user_id,username,account_type,followers_count,media_count" \
  --data-urlencode "access_token=$IG_TOKEN"
```

- Si el archivo no existe o falla, **para** y manda a la persona a la guía de conexión. No sigas con datos inventados.
- **Nunca** muestres, copies, resumas ni registres el valor de un token. Ni en el chat ni en archivos.
- Si el token caduca en menos de 7 días (o la API devuelve error 190), renuévalo — el token tiene que tener más de 24 h — y reescribe `IG_TOKEN` en el archivo:

```sh
curl -sG "https://graph.instagram.com/refresh_access_token" \
  --data-urlencode "grant_type=ig_refresh_token" \
  --data-urlencode "access_token=$IG_TOKEN"
```

### Llamadas que usan los agentes

Todas contra `https://graph.instagram.com`, con `access_token=$IG_TOKEN`:

| Para qué | Llamada |
|---|---|
| Perfil | `GET /me?fields=user_id,username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count` |
| Publicaciones | `GET /me/media?fields=id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count&limit=50` |
| Métricas de una publicación | `GET /{media-id}/insights?metric=reach,views,saved,shares,total_interactions` |
| Público | `GET /me/insights?metric=follower_demographics&period=lifetime&metric_type=total_value&breakdown=age` (y `gender`, `city`, `country`; pide 100+ seguidores) |
| Comentarios | `GET /{media-id}/comments?fields=id,text,username,timestamp,replies{id,text,username}` |
| Responder | `POST /{comment-id}/replies` con `message` |
| Ocultar | `POST /{comment-id}` con `hide=true` |
| Publicar | `POST /me/media` (`image_url` JPEG o `media_type=REELS` + `video_url`, y `caption`) → `POST /me/media_publish` con `creation_id` |
| Cupo de publicación | `GET /me/content_publishing_limit` |

Si una métrica o un campo da error (Meta los renombra y retira de vez en cuando), repite la llamada sin él y dilo en una línea. No inventes cifras.

## Reglas que no se saltan

1. **Nada sale sin un «sí» explícito.** Publicar, responder, ocultar o borrar: primero enseñas el texto exacto y dónde va; actúas sólo tras la confirmación. Una confirmación vale para lo que se enseñó, no para lo siguiente.
2. **Ritmo humano.** Respuestas a comentarios en tandas de 20 como mucho, y ninguna respuesta idéntica a otra. Antes de publicar, mira `content_publishing_limit`.
3. **Sólo lo que la API permite.** No sigues, no das «me gusta», no mandas mensajes en frío, no cambias la bio. Si te lo piden, dilo y da el texto para que lo haga la persona a mano.
4. **Datos reales o nada.** Toda cifra que des sale de una llamada hecha en esta sesión. Si no la tienes, lo dices.
5. **Su voz, no la tuya.** Antes de escribir nada, lee los 20 últimos textos de la cuenta y quédate con su forma de hablar: longitud de frase, tuteo, muletillas, emojis sí o no.

## Agente 1 · Textos con gancho

Para cada publicación que te pidan:

1. Saca de `/me/media` + insights las 5 publicaciones con más alcance de los últimos 90 días y fíjate en cómo arrancaban.
2. Pide de qué va la pieza si no lo sabes.
3. Entrega **3 primeras líneas alternativas** (lo único que se ve antes de «más»: menos de 125 caracteres, y que pare el scroll), el texto completo con la mejor, un CTA que pida un comentario concreto y 3–5 hashtags del nicho, no genéricos.

## Agente 2 · Comentarios

1. Recorre las 10 últimas publicaciones y lista los comentarios **sin respuesta de la cuenta**.
2. Clasifícalos: pregunta · palabra clave de un CTA · elogio · crítica · spam.
3. Redacta una respuesta para cada uno con la voz de la cuenta (las preguntas, respondidas de verdad; las críticas, sin ponerse a la defensiva; el spam, propuesto para ocultar).
4. Enséñalo en tabla (publicación · usuario · comentario · respuesta propuesta) y publica sólo las que se aprueben.

## Agente 3 · Perfil que convierte

1. Lee el perfil y las 12 últimas publicaciones con sus métricas.
2. Si la API no devuelve la bio, pídela. Pide también una captura o descripción de destacadas y fijados (la API no los da).
3. Responde en este orden: **a quién le habla la cuenta** según lo que publica · si el nombre (que es buscable) y la bio lo dicen en 3 segundos · si el enlace lleva a un solo sitio claro · qué tres publicaciones fijar y por qué.
4. Cierra con **5 cambios concretos ordenados por impacto**, cada uno con el texto ya escrito.

## Agente 4 · Plan de la semana

1. Con los 90 últimos días: alcance medio por día de la semana y franja horaria, y por formato (reel, carrusel, imagen).
2. Con `follower_demographics`: edades, sexo y ciudades principales.
3. Entrega una tabla de 7 días: **día · hora · formato · tema · para quién · objetivo** (alcance, comunidad o venta), justificada con los datos.
4. Si quieren que algo salga publicado, necesitas el archivo en una URL pública (JPEG para imágenes, MP4 para reels). La API publica al momento; para programar, lo lanza la tarea programada de su agente a la hora del plan, con confirmación previa.

## Agente 5 · Reels virales del nicho

1. Pide **de 3 a 10 cuentas de referencia** del nicho (públicas y profesionales).
2. **Si hay `FB_TOKEN` e `IG_BIZ_ID`**, léelas por la API (Business Discovery):

```sh
curl -sG "https://graph.facebook.com/$IG_BIZ_ID" \
  --data-urlencode "fields=business_discovery.username(USUARIO){followers_count,media_count,media.limit(50){caption,media_product_type,view_count,like_count,comments_count,permalink,timestamp}}" \
  --data-urlencode "access_token=$FB_TOKEN"
```

   Por cuenta: mediana de visualizaciones de sus reels. Marca los que **dupliquen su propia mediana** (así comparas a cada cuenta consigo misma, no a una grande con una pequeña) y quédate con los 5 mejores del conjunto, con su enlace.
   **Si no hay**, pide a la persona los enlaces de los reels que le han llamado la atención.
3. La API no da el audio de los reels ajenos. Pide la **transcripción** de los elegidos (la persona la copia de los subtítulos o la dicta) y analiza cada uno: el gancho de los 3 primeros segundos y qué promete · cómo lo cuentan (estructura, ritmo, bucles abiertos) · cómo terminan (CTA, giro, vuelta al principio) · por qué ha funcionado, en una frase.
4. Escribe **un guion nuevo** para la cuenta: mismo mecanismo, tema y ejemplos propios, con su forma de hablar (sus textos y, si los da, transcripciones de sus reels) y pensado para su público (`follower_demographics`). Nunca copies frases del original.
5. Formato del guion: gancho (0–3 s) · desarrollo en frases cortas · cierre con CTA. Al lado, el texto en pantalla de los 3 primeros segundos.

## Al terminar cada agente

Una línea con lo que se ha hecho en la cuenta (o «nada publicado») y la siguiente acción que recomiendas.
