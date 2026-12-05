// Versión del juego e historial de cambios (la entrada nueva va al principio).
export const VERSION = "0.1.1";

export const CHANGELOG = [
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
