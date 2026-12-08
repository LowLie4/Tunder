// Versión del juego e historial de cambios (la entrada nueva va al principio).
export const VERSION = "0.8.1";

export const CHANGELOG = [
  {
    version: "0.8.1",
    fecha: "2026-12-08",
    cambios: [
      "En la portada, abajo y en pequeño, se ve el estado de cada IA (Groq 120b, Groq 20b, Gemini) con un puntito: verde disponible, ámbar con límite o saturada, rojo caída o mal configurada, gris sin datos. Al tocarlo se ve el motivo.",
      "Nueva acción «estado-ia»: el servidor prueba cada IA como mucho una vez cada 2 minutos (una petición mínima) y además aprovecha el resultado de las partidas reales.",
    ],
  },
  {
    version: "0.8.0",
    fecha: "2026-12-08",
    cambios: [
      "Se quita OpenRouter (y ORDEN_IA): la IA vuelve a ser solo Groq (gpt-oss-120b y gpt-oss-20b de reserva) y Gemini como última reserva.",
      "Se mantienen el ahorro de tokens, los avisos de fallo detallados y el «qué IA ha contestado» del final.",
    ],
  },
  {
    version: "0.7.2",
    fecha: "2026-12-07",
    cambios: [
      "Cada mensaje del chat gasta muchos menos tokens: razonamiento «low» en gpt-oss, ficha compacta y solo los últimos 30 mensajes del historial. Así el cupo diario de Groq dura bastante más.",
      "El aviso de fallo distingue el cupo DIARIO del límite por minuto y dice cuándo se renueva (p. ej. «cupo DIARIO de tokens agotado, se renueva en 1 h 2 min»).",
      "Si Gemini está saturado (503), se reintenta tras unos segundos; el aviso dice «modelo saturado» en vez de «caído».",
      "Si una IA devuelve una respuesta vacía, el aviso dice el motivo y el modelo.",
    ],
  },
  {
    version: "0.7.1",
    fecha: "2026-12-07",
    cambios: [
      "En la ficha secreta del final se ve qué IA (proveedor y modelo) ha contestado en tu chat y cuál decidió, para comparar modelos. También sale en la consola del navegador.",
      "Personaje más natural: ya no recita su lista de gustos, no repite lo que le acabas de escribir y sigue el hilo de toda la conversación.",
    ],
  },
  {
    version: "0.7.0",
    fecha: "2026-12-07",
    cambios: [
      "Nuevo proveedor de IA opcional: OpenRouter (modelos gratis). Se activa guardando OPENROUTER_API_KEY en Supabase.",
      "Modelo configurable con MODELO_OPENROUTER (por defecto openrouter/free, que elige un modelo gratis disponible; si el elegido falla, recurre a él).",
      "Orden de las IA configurable con ORDEN_IA (por defecto Groq → OpenRouter → Gemini; p. ej. «openrouter,groq,gemini» para que OpenRouter sea la principal).",
    ],
  },
  {
    version: "0.6.4",
    fecha: "2026-12-07",
    cambios: [
      "Decisión final más fiable: si Groq responde «límite por minuto» (429), la función espera lo que pide Groq y reintenta (hasta 45 s en total) en lugar de rendirse.",
      "Nuevo modelo de reserva dentro de Groq (gpt-oss-20b, con su propio cupo) antes de pasar a Gemini, en el chat y en la decisión.",
      "La decisión pide razonamiento «low» a Groq para gastar menos tokens por minuto.",
    ],
  },
  {
    version: "0.6.3",
    fecha: "2026-12-07",
    cambios: [
      "Los errores internos de la función (500) también explican la causa en pequeño, p. ej. si falta ejecutar una migración de la base de datos (como la del tono fuego).",
      "Si la base de datos rechaza los datos, el juego ya no repite la petición.",
    ],
  },
  {
    version: "0.6.2",
    fecha: "2026-12-06",
    cambios: [
      "Cuando la IA falla, debajo del mensaje del personaje («se me ha ido la cobertura»…) sale en pequeño y entre paréntesis qué está pasando: p. ej. «la IA está fallando: Groq: límite gratuito agotado (429) · Gemini: servicio caído (503)».",
      "Lo mismo al crear el personaje, en la decisión final y cuando salta un límite del juego o no hay conexión con el servidor.",
      "Si la IA falla al crear el personaje ya no se reintenta tres veces (el servidor ya probó Groq y Gemini).",
    ],
  },
  {
    version: "0.6.1",
    fecha: "2026-12-06",
    cambios: [
      "Objetivos secretos más justos: cada objetivo lleva un criterio concreto y la IA los juzga como árbitro generoso (p. ej. el mote vale aunque lo propongas tú).",
      "En el ranking se ve el motivo por el que el objetivo cuenta o no.",
    ],
  },
  {
    version: "0.6.0",
    fecha: "2026-12-06",
    cambios: [
      "Nuevo tono «fuego» 🔥, el más subido: humor sexual adulto e insinuaciones muy directas, sin llegar nunca a lo explícito. Necesita ejecutar la migración 20261206000000_tono_fuego.sql.",
      "Personajes «hueso duro de roer»: 3 de cada 10 son secos, exigentes y difíciles de impresionar. Se descubre en su ficha al final.",
      "Objetivos secretos: cada jugador recibe una misión distinta al empezar el chat; al final la IA juzga si la cumplió (+30 puntos).",
      "Marcador de la sala: puntuación + 50 por conseguir la cita + 30 por objetivo, acumulado entre revanchas y visible en la sala con 👑 para quien lidera.",
      "Sonidos sintetizados (mensajes, match, cuenta atrás, pausa y revelación) con botón para silenciar.",
    ],
  },
  {
    version: "0.5.1",
    fecha: "2026-12-06",
    cambios: [
      "El anfitrión puede echar a jugadores desde la sala de espera (botón «Echar»). Quien es echado vuelve al inicio con un aviso y no puede volver a entrar en esa sala; su hueco queda libre.",
      "Corregido: al salir de una sala se conservan los parámetros de la dirección (p. ej. ?red=local).",
    ],
  },
  {
    version: "0.5.0",
    fecha: "2026-12-06",
    cambios: [
      "Botón de pausa en el chat: cualquier jugador puede pausar la partida para todos (se congela el reloj y no se puede escribir) y cualquiera la reanuda.",
      "Tono picante más atrevido: el personaje tontea con descaro, sigue y sube los dobles sentidos y ya no corta por ligar o ser directo; solo frena lo explícito, lo guarro sin gracia o lo irrespetuoso.",
      "En picante, las líneas rojas del personaje ya no pueden ser sobre ligar, y en la decisión final el tonteo con chispa suma puntos.",
    ],
  },
  {
    version: "0.4.1",
    fecha: "2026-12-06",
    cambios: ["Fotos de perfil: 5 chicas y 5 chicos generados con IA (personas ficticias), en WebP 3:4."],
  },
  {
    version: "0.4.0",
    fecha: "2026-12-06",
    cambios: [
      "El juego pasa a llamarse Tunder, con logo e iconos SVG propios.",
      "Interfaz nueva con estilo de app de citas: tarjeta de perfil del match con foto, chat tipo mensajería con «escribiendo…» y emoción del personaje, ranking con barras y pantalla de «¡Es una cita!».",
      "Fotos de perfil por género (assets/fotos/); si no hay foto se muestra la inicial sobre un degradado.",
      "Corregido: los botones del anfitrión ya no se ven en los invitados.",
    ],
  },
  {
    version: "0.3.1",
    fecha: "2026-12-06",
    cambios: [
      "Conexión: se añade un servidor TURN público de reserva para que puedan conectarse dispositivos en redes que no dejan conexión directa (p. ej. dos móviles con datos).",
      "Al unirse se ve en qué paso está la conexión y, si falla, se explica por qué (sin servidores, sala no encontrada o redes incompatibles). Espera hasta 45 s.",
      "Modo de pruebas ?red=local para jugar entre pestañas del mismo navegador sin red.",
    ],
  },
  {
    version: "0.3.0",
    fecha: "2026-12-06",
    cambios: [
      "Fase 2: modo multijugador P2P con Trystero (WebRTC + relés de Nostr). Crear sala con código de 5 letras y unirse con el código o con el enlace.",
      "Sala de espera de 2 a 6 jugadores con avatar; el anfitrión elige chico/chica/sorpresa, tono y tiempo (3-10 min) y controla reloj, fases y resultado.",
      "Fases: sala, presentación común, chat con tiempo límite (cada uno solo ve su chat), «pensando» y revelación con la puntuación de todos.",
      "Reconexión: al recargar la pestaña se recupera la sala y el chat. Revancha rápida con un personaje nuevo y la misma sala.",
      "Se mantiene el modo en solitario.",
    ],
  },
  {
    version: "0.2.0",
    fecha: "2026-12-05",
    cambios: [
      "Página jugable para un jugador (index.html) lista para GitHub Pages: inicio, chat con reloj y revelación con la ficha secreta.",
      "El personaje habla como alguien joven de hoy: minúsculas, abreviaturas, alguna errata, casi sin emojis y nada cordial.",
      "La cara del personaje cambia según su emoción (provisional hasta el avatar 3D).",
    ],
  },
  {
    version: "0.1.1",
    fecha: "2026-12-05",
    cambios: [
      "Gemini: el modelo por defecto pasa a gemini-3.5-flash-lite (gemini-2.5-flash ya no está disponible para cuentas nuevas).",
    ],
  },
  {
    version: "0.1.0",
    fecha: "2026-12-05",
    cambios: [
      "Fase 1: Edge Function «cita» con las acciones crear-personaje, responder y decidir.",
      "IA con plan gratuito: Groq como principal y Gemini como reserva; el servidor valida siempre el JSON.",
      "Tablas citas_sesiones, citas_mensajes y citas_uso con tope diario y por partida, y caducidad a las 24 h.",
      "Tono «suave» o «picante» y posibilidad de que el personaje no elija a nadie.",
      "Cliente api.js con reintentos y mensajes amables, y reglas puras en game.js.",
    ],
  },
];
