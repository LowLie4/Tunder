# 💘 Tunder

Juego de navegador multijugador: varios jugadores chatean **cada uno por separado** con el mismo personaje controlado por una IA e intentan convencerle para tener una cita. Cuando se acaba el tiempo, el personaje lee todas las conversaciones y decide con quién se va (o con nadie) y explica por qué.

> Estado: **fase 2**: multijugador por salas (2-6 jugadores) y modo en solitario. El avatar 3D y los sonidos llegan en la fase 3.
>
> Jugar: <https://lowlie4.github.io/Tunder/>

## Cómo se juega

1. Escribe tu nombre y elige avatar.
2. **Crear sala**: te da un código de 5 letras (y un enlace para invitar). Tus amigos pulsan **Unirse** con ese código.
3. El anfitrión elige si queréis una chica, un chico o sorpresa, el tono (suave/picante/fuego) y el tiempo (3-10 min), y pulsa **Empezar**.
4. El personaje se presenta a todos y empieza el chat: **cada uno chatea a solas con él** y nadie ve los chats de los demás.
5. Al acabar el tiempo el personaje lee todas las conversaciones, anuncia con quién se va (o con nadie) y se ven las puntuaciones, lo mejor y lo peor de cada uno y su ficha secreta.
6. **Revancha**: el anfitrión puede empezar otra ronda con un personaje nuevo en la misma sala.

También puedes **jugar en solitario** sin crear sala.

- **Echar**: en la sala de espera el anfitrión puede echar a cualquier jugador (también a los desconectados que ocupan hueco). No podrá volver a entrar en esa sala.
- **Pausa**: durante el chat, cualquier jugador puede pulsar ⏸ para pausar la partida a todos (el reloj se congela y no se puede escribir). Cualquiera la reanuda.
- **Tonos**: en *suave* el personaje es coqueto pero blanco; en *picante* tontea con descaro, dobles sentidos e insinuaciones y le gusta que le sigan el juego; en *fuego* va a saco con humor sexual adulto e insinuaciones muy directas. En todos, nunca contenido sexual explícito ni gráfico: insinúa, no describe.
- **Personajes duros**: 3 de cada 10 personajes son «hueso duro de roer»: secos, exigentes y difíciles de impresionar (y eligen «nadie» con más facilidad). No se sabe hasta ver su ficha al final.
- **Objetivo secreto**: al empezar el chat a cada jugador le toca una misión distinta (p. ej. «consigue que te ponga un mote»). Al final la IA juzga si la cumpliste leyendo tu chat, con un criterio concreto por objetivo, y en el ranking se ve el motivo. No cambia a quién elige, pero da puntos.
- **Marcador**: cada ronda sumas tu puntuación (0-100) + 50 si te elige + 30 si cumples el objetivo. El total se ve en la sala (👑 para quien va primero) y se mantiene entre revanchas.
- **Fallos de la IA**: si Groq y Gemini fallan, el personaje dice algo tipo «se me ha ido la cobertura» y debajo, en pequeño, sale la causa por proveedor (clave no válida, límite gratuito agotado, modelo no disponible, servicio caído, filtro de contenido…). Nunca se muestra el texto crudo del proveedor. Los errores internos de la función también explican la causa (p. ej. «falta ejecutar la migración del tono fuego»).
- **Qué IA ha contestado**: al final, en «Ver su ficha secreta», salen el proveedor y el modelo que han respondido en tu chat (con cuántos mensajes) y el que decidió.
- **Sonidos**: sintetizados en el navegador (mensajes, match, cuenta atrás, pausa, revelación). Se silencian con el botón del altavoz.

### Multijugador
- Es P2P: los navegadores se conectan entre sí (WebRTC) y usan relés públicos de Nostr solo para encontrarse. No hay servidor de juego.
- El **anfitrión manda**: reloj, fases y llamada final a la IA. Si el anfitrión cierra la pestaña, la partida se queda esperando hasta que vuelva (si recarga, se recupera).
- Si un invitado recarga la pestaña, vuelve a la sala y recupera su chat.
- Para probar con varios jugadores en el mismo ordenador, usa pestañas distintas (cada pestaña es un jugador).
- Si dos dispositivos no pueden conectarse directamente (datos móviles, routers estrictos), la conexión pasa por un servidor TURN público y gratuito (`openrelay.metered.ca`). Si aun así no conecta, probad con wifi en lugar de datos o al revés.
- Modo de pruebas sin red: añade `?red=local` a la dirección y abre varias pestañas del mismo navegador.

## Cómo funciona

- **Frontend estático** (HTML + JS con módulos ES, sin compilar), publicado en GitHub Pages.
- **Edge Function de Supabase** `cita`: proxy seguro hacia la IA. Las claves solo viven ahí como secretos.
- **IA gratuita**: Groq (`openai/gpt-oss-120b`) como principal, Groq `openai/gpt-oss-20b` como primera reserva (cada modelo de Groq tiene su propio cupo por minuto), OpenRouter (modelos gratis, opcional) y Google Gemini (`gemini-3.5-flash-lite`) como última reserva. En la decisión final, si Groq responde 429 (límite por minuto), la función espera lo que pide y reintenta (hasta 45 s).
- La ficha secreta del personaje se guarda en la base de datos; el navegador solo ve nombre, edad, profesión, ciudad y su frase de presentación.

### Acciones de la función

| Acción | Entrada | Salida |
|---|---|---|
| `crear-personaje` | `genero` (chico/chica/sorpresa), `tono` (suave/picante/fuego) | `session_id`, `personaje` (datos públicos) |
| `responder` | `session_id`, `player_id`, `nombre`, `mensajes[]` | `texto`, `emocion`, `pausa_ms` |
| `decidir` | `session_id`, `jugadores[{player_id, nombre, objetivo}]` (objetivo = id de `objetivos.js`) | `elegido` (id o `"nadie"`), `mensaje_final`, `valoraciones[]` (con `objetivo_cumplido`), `ficha` |

### Protecciones
- 300 caracteres por mensaje, 15 mensajes por jugador y minuto, 40 respuestas por jugador y 260 llamadas por partida.
- Tope global diario de llamadas a la IA (`LIMITE_DIARIO`, por defecto 1200) para no salir del plan gratuito.
- CORS solo para `https://lowlie4.github.io` y `localhost:8000` (configurable con `ORIGENES_PERMITIDOS`).
- Las sesiones caducan a las 24 h y se borran cada hora con `pg_cron`.
- Si la IA falla, el personaje contesta algo amable («perdona, me ha llegado una notificación…»).

## Puesta en marcha

1. **Claves gratuitas**
   - Groq: crea una API key en <https://console.groq.com/keys>.
   - Gemini: crea una API key en <https://aistudio.google.com/apikey>.
   - OpenRouter (opcional): crea una API key en <https://openrouter.ai/keys>. Gratis: 50 peticiones/día con modelos `:free` (1.000/día si cargas 10 $ una vez).
2. **Base de datos**: ejecuta en orden los archivos de `supabase/migrations/` (`20261205000000_citas.sql` y `20261206000000_tono_fuego.sql`) en el *SQL Editor* de Supabase (o `supabase db push`).
3. **Función** (con la CLI de Supabase):
   ```bash
   supabase login
   supabase link --project-ref TU-PROYECTO
   supabase secrets set GROQ_API_KEY=... GEMINI_API_KEY=... OPENROUTER_API_KEY=...
   supabase functions deploy cita --no-verify-jwt
   ```
   Variables opcionales: `MODELO_GROQ`, `MODELO_GROQ_RESERVA`, `MODELO_OPENROUTER` (por defecto `openrouter/free`; pon un modelo `:free` concreto para fijar la «voz»), `MODELO_GEMINI`, `ORDEN_IA` (p. ej. `openrouter,groq,gemini`; por defecto `groq,openrouter,gemini`), `LIMITE_DIARIO`, `ORIGENES_PERMITIDOS` (separados por comas).
4. **Cliente**: pon la URL de tu función en `js/config.js` (la URL usa el *slug* de la función, el que aparece en la dirección del panel de Supabase).
5. **GitHub Pages**: en el repositorio, *Settings → Pages → Build and deployment → Source: Deploy from a branch*, rama `main`, carpeta `/ (root)`. En un par de minutos estará en `https://lowlie4.github.io/Tunder/`.

### Probar en local

```bash
python3 -m http.server 8000
```

y abre <http://localhost:8000/>.

### Editor web de Supabase

Si despliegas la función pegándola en el editor web (sin CLI), usa el archivo único `pruebas/cita-un-archivo.ts`, que se genera a partir de `supabase/functions/cita/`.

## Tests

```bash
node --test tests/*.test.mjs
```

## Estructura

```
assets/fotos/  fotos de perfil del personaje (ver LEEME.md)
index.html     juego (pantallas: inicio, sala, presentación, chat, revelación)
css/           estilos
js/            cliente: main (interfaz), game y online (reglas puras), net (Trystero), api, config, versión
vendor/        three.module.js (0.160) y trystero.mjs (0.27, Nostr) con sus licencias
supabase/      Edge Function «cita» y migraciones SQL
tests/         tests de la lógica pura
pruebas/       páginas de prueba locales (no se suben al repositorio)
```
