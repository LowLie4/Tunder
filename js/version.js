// Versión del juego e historial de cambios (la entrada nueva va al principio).
export const VERSION = "0.2.0";

export const CHANGELOG = [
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
