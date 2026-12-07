# Tunder — normas del proyecto

Juego de navegador multijugador: varios jugadores chatean **cada uno por separado** con el mismo personaje controlado por una IA e intentan conseguir una cita. Al acabar el tiempo, la IA lee todas las conversaciones y decide con quién se va (o con nadie).

## Idioma
- Habla siempre en **español** con el usuario.
- Textos del juego, comentarios del código, CHANGELOG y mensajes de commit: en español.

## Tecnología (obligatorio)
- Frontend **sin compilar**: HTML + CSS + JavaScript con módulos ES e *import map*. Nada de npm build, Vite ni TypeScript en el cliente. Se publica en **GitHub Pages**.
- Three.js 0.160 en `vendor/three.module.js` (personaje low-poly generado por código, sin modelos descargados).
- Multijugador P2P con Trystero (`vendor/trystero.mjs`, relés Nostr). Código de sala de 5 letras sin I, O, 0 ni 1. El anfitrión manda (reloj, fases, resultado).
- Sin inicio de sesión: nombre y avatar en `localStorage`. **No hay jugadores bot**; la única IA es el personaje.
- Tests: `node --test tests/*.test.mjs` para toda la lógica pura.

## IA del personaje
- Proveedores con plan gratuito: **Groq** (principal), **OpenRouter** (modelos `:free`, opcional) y **Google Gemini** (reserva). Orden configurable con `ORDEN_IA`. Modelos en constantes / variables de entorno (`MODELO_GROQ`, `MODELO_GROQ_RESERVA`, `MODELO_OPENROUTER`, `MODELO_GEMINI`). Groq limita tokens por minuto y por modelo: la decisión final espera y reintenta los 429.
- **Las claves NUNCA van en el navegador ni en el repositorio.** Solo como secretos de Supabase (`supabase secrets set GROQ_API_KEY=... GEMINI_API_KEY=... OPENROUTER_API_KEY=...`).
- Todas las llamadas pasan por la Supabase Edge Function `supabase/functions/cita/` (acciones `crear-personaje`, `responder`, `decidir`).
- La ficha secreta del personaje vive en la tabla `citas_sesiones`; el cliente solo recibe `session_id` y datos públicos hasta la revelación.
- El servidor valida siempre el JSON de la IA antes de devolverlo. Los errores de la IA se convierten en un mensaje amable del personaje.
- Tono: «suave», «picante» (dobles sentidos, palabrotas, *roasts*) o «fuego» (humor sexual adulto, insinuaciones muy directas). **Nunca contenido sexual explícito ni gráfico** en ningún nivel. Personaje siempre adulto (21–35).
- Algunos personajes son «duros» (`dificultad` la decide el sorteo, no la IA). Objetivos secretos solo de la lista `objetivos.js` (el cliente manda el id, nunca texto).
- El personaje puede decidir no irse con nadie (final gracioso), pero solo si nadie convence.

## Forma de trabajar
- Por fases. Tras cada cambio: pasar tests, añadir entrada al CHANGELOG (`js/version.js`, la nueva arriba), actualizar el README y hacer commit en español.
- Los scripts y páginas de prueba locales van en `pruebas/` (ignorado por git). Los tests automáticos (`tests/`) sí se suben.
- No afirmes que algo funciona en el navegador si no lo has comprobado: di qué debe probar el usuario.
- Nada de propiedad intelectual de terceros.
