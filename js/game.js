// Reglas puras del juego (sin DOM ni red), probadas con node --test.

export const LONGITUD_MENSAJE = 300;
export const CADENCIA_MS = 2000; // 1 mensaje cada 2 s como máximo
export const LETRAS_SALA = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O (y sin dígitos)

/** Comprueba un mensaje antes de enviarlo. Devuelve { ok, texto?, error? }. */
export function validarMensaje(texto) {
  const t = String(texto ?? "").trim();
  if (!t) return { ok: false, error: "Escribe algo 😉" };
  if (t.length > LONGITUD_MENSAJE) return { ok: false, error: `Máximo ${LONGITUD_MENSAJE} caracteres` };
  return { ok: true, texto: t };
}

/** ¿Puede enviar ya? Devuelve los ms que faltan (0 = sí). */
export function esperaParaEnviar(ultimoEnvio, ahora) {
  if (!ultimoEnvio) return 0;
  return Math.max(0, CADENCIA_MS - (ahora - ultimoEnvio));
}

/** Código de sala de 5 letras sin I, O, 0 ni 1. */
export function generarCodigoSala(rng = Math.random) {
  let c = "";
  for (let i = 0; i < 5; i++) c += LETRAS_SALA[Math.floor(rng() * LETRAS_SALA.length)];
  return c;
}

export function normalizarCodigoSala(texto) {
  const c = String(texto ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  return c.length === 5 && [...c].every((l) => LETRAS_SALA.includes(l)) ? c : null;
}

/** Identificador de jugador aleatorio y estable (se guarda en localStorage). */
export function generarIdJugador(rng = Math.random) {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  let id = "j_";
  for (let i = 0; i < 12; i++) id += abc[Math.floor(rng() * abc.length)];
  return id;
}

/**
 * Cola de mensajes del jugador: los que escribe mientras el personaje "escribe…"
 * se acumulan y se envían juntos en la siguiente petición.
 */
export function crearCola() {
  let pendientes = [];
  let ocupado = false;
  return {
    añadir(texto) { pendientes.push(texto); },
    /** Si no hay petición en curso, devuelve el lote a enviar y marca ocupado. */
    tomarLote() {
      if (ocupado || !pendientes.length) return null;
      const lote = pendientes.slice(0, 6);
      pendientes = pendientes.slice(6);
      ocupado = true;
      return lote;
    },
    terminar() { ocupado = false; },
    get ocupado() { return ocupado; },
    get pendientes() { return pendientes.length; },
  };
}

/** Formatea los ms que quedan como m:ss (nunca negativo). */
export function formatearReloj(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Minutos de chat permitidos: de 3 a 10, por defecto 5. */
export function normalizarMinutos(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(10, Math.max(3, n)) : 5;
}

/** Cara provisional para cada emoción (hasta que llegue el avatar 3D). */
export const CARAS = {
  feliz: "😊", risa: "😂", sonrojo: "😳", neutral: "🙂", aburrido: "😑", molesto: "😠", sorpresa: "😮",
};

/** Número de fotos de perfil por género en assets/fotos/ (chica-1.webp … chico-5.webp). */
export const FOTOS_POR_GENERO = 5;

/**
 * Foto de perfil del personaje. Depende solo del género y del session_id,
 * así todos los jugadores ven la misma foto para el mismo personaje.
 */
export function rutaFoto(genero, sessionId) {
  const g = genero === "chico" ? "chico" : "chica";
  let h = 0;
  for (const c of String(sessionId ?? "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `assets/fotos/${g}-${(h % FOTOS_POR_GENERO) + 1}.webp`;
}

/** Inicial para la foto de reserva (si no hay imagen). */
export const inicial = (nombre) => (String(nombre ?? "").trim()[0] ?? "?").toUpperCase();
