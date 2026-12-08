// Llamadas a la Edge Function "cita" con reintentos y errores amables.
// Nunca lleva claves: la función es pública y se protege en el servidor.

export const MENSAJE_SIN_CONEXION = "perdona, me ha llegado una notificación… ¿qué decías?";

/** Explicación corta cuando ni siquiera se llega a la IA (red o servidor). */
export function explicarFalloRed(e) {
  if (e?.aviso) return e.aviso;
  if (e?.estado) return `fallo del servidor del juego (${e.estado}${e.message && !/^Error \d+$/.test(e.message) ? `: ${e.message}` : ""})`;
  return "sin conexión con el servidor del juego";
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Crea un cliente. `fetchFn` y `esperar` se pueden sustituir en los tests.
 */
export function crearClienteApi({ url, fetchFn = (...a) => fetch(...a), esperar = dormir, reintentos = 2 } = {}) {
  async function llamar(accion, datos) {
    let ultimoError;
    for (let intento = 0; intento <= reintentos; intento++) {
      if (intento) await esperar(600 * 2 ** (intento - 1));
      try {
        const resp = await fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accion, ...datos }),
        });
        const cuerpo = await resp.json().catch(() => ({}));
        if (resp.ok) return cuerpo;
        // 4xx: no se reintenta (salvo 429 sin mensaje propio)
        if (resp.status < 500 && resp.status !== 408) {
          const e = new Error(cuerpo.mensaje || `Error ${resp.status}`);
          e.estado = resp.status;
          e.codigo = cuerpo.error;
          throw e;
        }
        ultimoError = new Error(cuerpo.mensaje || `Error ${resp.status}`);
        ultimoError.estado = resp.status;
        ultimoError.aviso = cuerpo.aviso;
        // El servidor ya probó todas las IA, o la base de datos rechaza los datos: no insistir
        if (cuerpo.error === "ia" || /migración|base de datos/.test(cuerpo.aviso ?? "")) break;
      } catch (e) {
        if (e.estado && e.estado < 500 && e.estado !== 408) throw e;
        ultimoError = e;
      }
    }
    throw ultimoError;
  }

  return {
    crearPersonaje: ({ genero, tono }) => llamar("crear-personaje", { genero, tono }),

    /** Nunca lanza: si algo falla, el personaje contesta algo amable. */
    async responder({ session_id, player_id, nombre, mensajes }) {
      try {
        return await llamar("responder", { session_id, player_id, nombre, mensajes });
      } catch (e) {
        if (e.estado === 404 || e.estado === 409) return { texto: e.message, emocion: "neutral", pausa_ms: 800, fin: true };
        return { texto: MENSAJE_SIN_CONEXION, emocion: "neutral", pausa_ms: 1500, fallo: true, aviso: explicarFalloRed(e) };
      }
    },

    decidir: ({ session_id, jugadores }) => llamar("decidir", { session_id, jugadores }),

    /** [{ id, nombre, estado: ok|limitado|caido|sin-clave|desconocido, detalle, hace_s }] */
    estadoIA: async () => (await llamar("estado-ia", {})).ias ?? [],
  };
}
