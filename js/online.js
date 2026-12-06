// Protocolo de la sala (lógica pura, sin red). El anfitrión es la única fuente de verdad:
// aplica estas funciones y reparte el estado completo a los invitados.
// La lista de jugadores crece por el final; quien se va se marca desconectado.
// Solo el anfitrión puede echar a alguien en la sala de espera (entonces sí se borra).
import { normalizarMinutos } from "./game.js";
import { OBJETIVOS, textoObjetivo } from "../supabase/functions/cita/objetivos.js";

export const FASES = ["sala", "presentacion", "chat", "pensando", "revelacion"];
export const MAX_JUGADORES = 6;
export const MIN_JUGADORES = 2;
export const DURACION_PRESENTACION_MS = 7000;
export const AVATARES = ["🦊", "🐼", "🐸", "🐙", "🦄", "🐯", "🐵", "🐧", "🐨", "🦁", "🐰", "🐲"];

const GENEROS = ["chico", "chica", "sorpresa"];
const TONOS = ["suave", "picante", "fuego"];
/** Puntos del marcador por ronda, además de la puntuación (0-100) que da el personaje. */
export const BONUS = { ELEGIDO: 50, OBJETIVO: 30 };

const limpiarNombre = (n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 24) || "Anónimo";
const limpiarAvatar = (a) => (AVATARES.includes(a) ? a : AVATARES[0]);

function normalizarConfig(c = {}, base = { genero: "sorpresa", tono: "picante", minutos: 5 }) {
  return {
    genero: GENEROS.includes(c.genero) ? c.genero : base.genero,
    tono: TONOS.includes(c.tono) ? c.tono : base.tono,
    minutos: c.minutos === undefined ? base.minutos : normalizarMinutos(c.minutos),
  };
}

/** Siguiente versión del estado (cada cambio la incrementa). */
const siguiente = (estado, cambios) => ({ ...estado, ...cambios, version: estado.version + 1 });

export function crearSala({ codigo, anfitrion, config, solo = false }) {
  return {
    version: 1,
    codigo,
    solo,
    anfitrion: anfitrion.player_id,
    fase: "sala",
    ronda: 1,
    config: normalizarConfig(config),
    jugadores: [{ player_id: anfitrion.player_id, nombre: limpiarNombre(anfitrion.nombre), avatar: limpiarAvatar(anfitrion.avatar), conectado: true }],
    sesion: null,       // { session_id, personaje }
    finChat: null,      // marca de tiempo LOCAL de quien tiene este estado
    resultado: null,
    aviso: null,        // texto para mostrar a todos (p. ej. error al crear el personaje)
    pausa: null,        // { por: nombre, restanteMs } mientras el chat está en pausa
    expulsados: [],     // player_id que el anfitrión ha echado: no pueden volver a esta sala
    objetivos: {},      // player_id → id del objetivo secreto de esta ronda
    marcador: {},       // player_id → { puntos, citas } acumulados en la sala
  };
}

/** Evita nombres repetidos añadiendo (2), (3)… */
function nombreUnico(jugadores, nombre, player_id) {
  const usados = new Set(jugadores.filter((j) => j.player_id !== player_id).map((j) => j.nombre.toLowerCase()));
  if (!usados.has(nombre.toLowerCase())) return nombre;
  for (let i = 2; ; i++) {
    const n = `${nombre} (${i})`;
    if (!usados.has(n.toLowerCase())) return n;
  }
}

/**
 * Un jugador entra o vuelve. Si ya estaba (mismo player_id) se reconecta y conserva su sitio.
 * Devuelve { estado } o { estado, error }.
 */
export function unirJugador(estado, j) {
  if (!j || typeof j.player_id !== "string" || !j.player_id) return { estado, error: "Jugador no válido" };
  if (estaExpulsado(estado, j.player_id)) return { estado, error: "El anfitrión te ha echado de esta sala." };
  const i = estado.jugadores.findIndex((x) => x.player_id === j.player_id);
  if (i >= 0) {
    const jugadores = estado.jugadores.map((x, k) => (k === i ? {
      ...x, conectado: true,
      // Solo se puede cambiar nombre/avatar en la sala de espera
      ...(estado.fase === "sala" ? { nombre: nombreUnico(estado.jugadores, limpiarNombre(j.nombre), j.player_id), avatar: limpiarAvatar(j.avatar) } : {}),
    } : x));
    return { estado: siguiente(estado, { jugadores }) };
  }
  if (estado.fase !== "sala") return { estado, error: "La partida ya ha empezado. Espera a la revancha." };
  if (estado.jugadores.length >= MAX_JUGADORES) return { estado, error: "La sala está llena (máximo 6)." };
  const nuevo = {
    player_id: j.player_id, nombre: nombreUnico(estado.jugadores, limpiarNombre(j.nombre), j.player_id),
    avatar: limpiarAvatar(j.avatar), conectado: true,
  };
  return { estado: siguiente(estado, { jugadores: [...estado.jugadores, nuevo] }) };
}

export function desconectarJugador(estado, player_id) {
  if (!estado.jugadores.some((j) => j.player_id === player_id && j.conectado)) return estado;
  return siguiente(estado, { jugadores: estado.jugadores.map((j) => (j.player_id === player_id ? { ...j, conectado: false } : j)) });
}

export const estaExpulsado = (estado, player_id) => (estado?.expulsados ?? []).includes(player_id);

/** El anfitrión echa a un jugador (solo en la sala de espera, y nunca a sí mismo). */
export function echarJugador(estado, player_id) {
  if (estado.fase !== "sala" || player_id === estado.anfitrion) return estado;
  if (!estado.jugadores.some((j) => j.player_id === player_id)) return estado;
  return siguiente(estado, {
    jugadores: estado.jugadores.filter((j) => j.player_id !== player_id),
    expulsados: [...(estado.expulsados ?? []), player_id],
  });
}

export function cambiarConfig(estado, cambios) {
  if (estado.fase !== "sala") return estado;
  return siguiente(estado, { config: normalizarConfig(cambios, estado.config) });
}

export const conectados = (estado) => estado.jugadores.filter((j) => j.conectado);

/** ¿Puede el anfitrión empezar? Devuelve { ok, motivo? }. */
export function puedeEmpezar(estado) {
  if (estado.fase !== "sala") return { ok: false, motivo: "La partida ya ha empezado" };
  const n = conectados(estado).length;
  if (!estado.solo && n < MIN_JUGADORES) return { ok: false, motivo: "Hacen falta al menos 2 jugadores" };
  return { ok: true };
}

export function iniciarPresentacion(estado) {
  if (!puedeEmpezar(estado).ok) return estado;
  return siguiente(estado, { fase: "presentacion", sesion: null, resultado: null, aviso: null });
}

/** Si falla la creación del personaje, volvemos a la sala con un aviso. */
export function fallarPresentacion(estado, aviso) {
  if (estado.fase !== "presentacion") return estado;
  return siguiente(estado, { fase: "sala", aviso });
}

export function ponerPersonaje(estado, sesion) {
  if (estado.fase !== "presentacion") return estado;
  return siguiente(estado, { sesion });
}

/** Reparte un objetivo secreto distinto a cada jugador (si hay más jugadores que objetivos, se repiten). */
export function repartirObjetivos(jugadores, rng = Math.random) {
  const ids = OBJETIVOS.map((o) => o.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1));
    [ids[i], ids[k]] = [ids[k], ids[i]];
  }
  return Object.fromEntries(jugadores.map((j, i) => [j.player_id, ids[i % ids.length]]));
}

export function iniciarChat(estado, ahora, rng = Math.random) {
  if (estado.fase !== "presentacion" || !estado.sesion) return estado;
  return siguiente(estado, {
    fase: "chat", finChat: ahora + estado.config.minutos * 60_000, pausa: null,
    objetivos: repartirObjetivos(estado.jugadores, rng),
  });
}

/** Texto del objetivo secreto de un jugador en esta ronda (o null). */
export const miObjetivo = (estado, player_id) => textoObjetivo(estado?.objetivos?.[player_id]);

/** Cualquier jugador puede pausar el chat (p. ej. le entra una llamada). El reloj se congela. */
export function pausar(estado, player_id, ahora) {
  if (estado.fase !== "chat" || estado.pausa) return estado;
  const j = estado.jugadores.find((x) => x.player_id === player_id);
  if (!j) return estado;
  return siguiente(estado, { pausa: { por: j.nombre, restanteMs: Math.max(0, estado.finChat - ahora) } });
}

/** Cualquiera puede reanudar: el reloj sigue desde donde se quedó. */
export function reanudar(estado, ahora) {
  if (estado.fase !== "chat" || !estado.pausa) return estado;
  return siguiente(estado, { finChat: ahora + estado.pausa.restanteMs, pausa: null });
}

/** Milisegundos de chat que quedan (congelados si está en pausa). */
export function tiempoRestante(estado, ahora) {
  if (estado?.pausa) return estado.pausa.restanteMs;
  return estado?.finChat == null ? 0 : Math.max(0, estado.finChat - ahora);
}

export function terminarChat(estado) {
  if (estado.fase !== "chat") return estado;
  return siguiente(estado, { fase: "pensando", pausa: null });
}

/** Puntos que suma un jugador en la ronda: puntuación + bonus por cita y por objetivo. */
export const puntosRonda = (v, elegido) =>
  (Number(v.puntuacion) || 0) + (v.player_id === elegido ? BONUS.ELEGIDO : 0) + (v.objetivo_cumplido ? BONUS.OBJETIVO : 0);

export function ponerResultado(estado, resultado) {
  if (estado.fase !== "pensando") return estado;
  const marcador = { ...(estado.marcador ?? {}) };
  for (const v of resultado?.valoraciones ?? []) {
    const m = marcador[v.player_id] ?? { puntos: 0, citas: 0 };
    marcador[v.player_id] = { puntos: m.puntos + puntosRonda(v, resultado.elegido), citas: m.citas + (v.player_id === resultado.elegido ? 1 : 0) };
  }
  return siguiente(estado, { fase: "revelacion", resultado, marcador });
}

/** Marcador de la sala para pintar: jugadores actuales ordenados por puntos. */
export function marcadorSala(estado) {
  return estado.jugadores
    .map((j) => ({ ...j, ...(estado.marcador?.[j.player_id] ?? { puntos: 0, citas: 0 }) }))
    .sort((a, b) => b.puntos - a.puntos);
}

/** Revancha: misma sala, personaje nuevo. Los desconectados se quedan en la lista pero sin jugar. */
export function revancha(estado) {
  if (estado.fase !== "revelacion") return estado;
  return siguiente(estado, { fase: "sala", ronda: estado.ronda + 1, sesion: null, finChat: null, resultado: null, aviso: null, pausa: null, objetivos: {} });
}

/** Jugadores que entran en la decisión: todos los que estaban al empezar el chat. */
export const jugadoresParaDecidir = (estado) =>
  estado.jugadores.map(({ player_id, nombre }) => ({ player_id, nombre, objetivo: estado.objetivos?.[player_id] ?? null }));

// ---------------------------------------------------------------------------
// Envío y recepción. Los relojes de cada máquina no coinciden, así que no se envía
// la hora de fin sino los milisegundos que quedan.
// ---------------------------------------------------------------------------
export function paraEnviar(estado, ahora) {
  const { finChat, ...resto } = estado;
  const restanteMs = estado.pausa ? estado.pausa.restanteMs : finChat == null ? null : Math.max(0, finChat - ahora);
  return { ...resto, restanteMs };
}

/**
 * El invitado recibe un estado. Lo ignora si es más viejo que el que tiene
 * (misma sala, misma ronda y versión menor). Devuelve el estado a usar.
 */
export function recibirEstado(local, recibido, ahora) {
  if (!recibido || typeof recibido !== "object" || !Array.isArray(recibido.jugadores) || !FASES.includes(recibido.fase)) return local;
  if (local && local.codigo === recibido.codigo && local.anfitrion === recibido.anfitrion) {
    if (recibido.ronda < local.ronda) return local;
    if (recibido.ronda === local.ronda && recibido.version <= local.version) return local;
  }
  const { restanteMs, ...resto } = recibido;
  return { ...resto, finChat: restanteMs == null ? null : ahora + restanteMs };
}

/** Ranking para la revelación: de mayor a menor puntuación, con nombre y avatar. */
export function ranking(estado) {
  const r = estado.resultado;
  if (!r) return [];
  return [...r.valoraciones]
    .map((v) => {
      const j = estado.jugadores.find((x) => x.player_id === v.player_id) ?? { nombre: "?", avatar: "❔" };
      return {
        ...v, nombre: j.nombre, avatar: j.avatar, elegido: v.player_id === r.elegido,
        objetivo: miObjetivo(estado, v.player_id), puntos_ronda: puntosRonda(v, r.elegido),
      };
    })
    .sort((a, b) => b.puntuacion - a.puntuacion);
}

// ---------------------------------------------------------------------------
// Conexión
// ---------------------------------------------------------------------------
/**
 * Servidores TURN: repetidor para cuando dos dispositivos no pueden hablar directamente
 * (datos móviles con CGNAT, routers estrictos, redes de empresa). Es un servicio público
 * gratuito (no es nuestro) y solo se usa si la conexión directa falla.
 */
export const TURN_PUBLICO = [
  {
    urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turn:openrelay.metered.ca:443?transport=tcp"],
    username: "openrelayproject", credential: "openrelayproject",
  },
];

/** ¿Es un error de Trystero de «nos encontramos pero no se pudo abrir la conexión directa»? */
export function esFalloConexion(err) {
  const t = String(err?.error?.message ?? err?.error ?? err?.message ?? err ?? "");
  return /after exchanging SDP|turnConfig|ICE/i.test(t);
}
