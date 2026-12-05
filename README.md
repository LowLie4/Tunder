# 💘 Primera Cita

Juego de navegador multijugador: varios jugadores chatean **cada uno por separado** con el mismo personaje controlado por una IA e intentan convencerle para tener una cita. Cuando se acaba el tiempo, el personaje lee todas las conversaciones y decide con quién se va (o con nadie) y explica por qué.

> Estado: **fase 1** (servidor de IA + tablas). El multijugador, el avatar 3D y la interfaz llegan en las siguientes fases.

## Cómo funciona

- **Frontend estático** (HTML + JS con módulos ES, sin compilar), publicado en GitHub Pages.
- **Edge Function de Supabase** `cita`: proxy seguro hacia la IA. Las claves solo viven ahí como secretos.
- **IA gratuita**: Groq (`openai/gpt-oss-120b`) como principal y Google Gemini (`gemini-3.5-flash-lite`) como reserva si el primero falla o se queda sin cupo.
- La ficha secreta del personaje se guarda en la base de datos; el navegador solo ve nombre, edad, profesión, ciudad y su frase de presentación.

### Acciones de la función

| Acción | Entrada | Salida |
|---|---|---|
| `crear-personaje` | `genero` (chico/chica/sorpresa), `tono` (suave/picante) | `session_id`, `personaje` (datos públicos) |
| `responder` | `session_id`, `player_id`, `nombre`, `mensajes[]` | `texto`, `emocion`, `pausa_ms` |
| `decidir` | `session_id`, `jugadores[{player_id, nombre}]` | `elegido` (id o `"nadie"`), `mensaje_final`, `valoraciones[]`, `ficha` |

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
2. **Base de datos**: ejecuta `supabase/migrations/20261205000000_citas.sql` en el *SQL Editor* de Supabase (o `supabase db push`).
3. **Función** (con la CLI de Supabase):
   ```bash
   supabase login
   supabase link --project-ref TU-PROYECTO
   supabase secrets set GROQ_API_KEY=... GEMINI_API_KEY=...
   supabase functions deploy cita --no-verify-jwt
   ```
   Variables opcionales: `MODELO_GROQ`, `MODELO_GEMINI`, `LIMITE_DIARIO`, `ORIGENES_PERMITIDOS` (separados por comas).
4. **Cliente**: pon la URL de tu función en `js/config.js`.

## Tests

```bash
node --test tests/*.test.mjs
```

## Estructura

```
js/            cliente (config, api, reglas puras, versión)
supabase/      Edge Function «cita» y migraciones SQL
tests/         tests de la lógica pura
pruebas/       páginas de prueba locales (no se suben al repositorio)
```
