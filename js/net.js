// Transporte de red. En el juego: Trystero con la estrategia Nostr (WebRTC entre jugadores; los
// relés Nostr públicos solo sirven para encontrarse). Con TURN público de reserva para redes
// que no dejan conectar directamente (p. ej. dos móviles con datos).
// Para desarrollo hay un transporte local entre pestañas del mismo navegador: añade ?red=local.
//
// Interfaz: enviar(tipo, datos, peerId?), on(tipo, f(datos, peerId)), alEntrar(f), alSalir(f),
//           alFallarConexion(f), estadoRelés() → { conectados, total }, salir()
import { esFalloConexion, TURN_PUBLICO } from "./online.js";

const APP_ID = "primera-cita-lowlie4-v1";

export const modoRed = () => (new URLSearchParams(location.search).get("red") === "local" ? "local" : "nostr");

export async function conectarSala(codigo) {
  return modoRed() === "local" ? transporteLocal(codigo) : await transporteTrystero(codigo);
}

// ---------------------------------------------------------------------------
// Trystero (Nostr)
// ---------------------------------------------------------------------------
async function transporteTrystero(codigo) {
  // Se carga solo al jugar en línea (es un módulo grande)
  const { joinRoom, getRelaySockets } = await import("../vendor/trystero.mjs");
  const sala = joinRoom({ appId: APP_ID, turnConfig: TURN_PUBLICO }, `sala-${codigo}`);
  const canal = sala.makeAction("msg");
  const oyentes = new Map();
  const fallos = [];

  sala.onError?.((e) => {
    console.warn("[red]", e?.error?.message ?? e?.message ?? e);
    if (esFalloConexion(e)) fallos.forEach((f) => f(e));
  });

  canal.onMessage((m, ctx) => {
    if (!m || typeof m !== "object" || typeof m.t !== "string") return;
    for (const f of oyentes.get(m.t) ?? []) {
      try { f(m.d, ctx.peerId); } catch (e) { console.error("[red]", e); }
    }
  });

  return {
    enviar(tipo, datos, peerId) {
      return canal.send({ t: tipo, d: datos }, peerId ? { target: peerId } : undefined).catch(() => { /* el otro se ha ido */ });
    },
    on(tipo, f) {
      if (!oyentes.has(tipo)) oyentes.set(tipo, []);
      oyentes.get(tipo).push(f);
    },
    alEntrar: (f) => sala.onPeerJoin(({ peerId }) => f(peerId)),
    alSalir: (f) => sala.onPeerLeave(({ peerId }) => f(peerId)),
    alFallarConexion: (f) => fallos.push(f),
    estadoRelés() {
      const socks = Object.values(getRelaySockets?.() ?? {});
      return { conectados: socks.filter((w) => w.readyState === 1).length, total: socks.length };
    },
    salir: () => { try { sala.leave()?.catch?.(() => {}); } catch { /* ya cerrada */ } },
  };
}

// ---------------------------------------------------------------------------
// Local (BroadcastChannel): pestañas del mismo navegador, para probar sin red.
// ---------------------------------------------------------------------------
function transporteLocal(codigo) {
  const ch = new BroadcastChannel(`${APP_ID}-${codigo}`);
  const yo = "L" + Math.random().toString(36).slice(2, 10);
  const h = { ent: [], sal: [] };
  const oyentes = new Map();
  const pares = new Map(); // peerId → último latido
  let cerrado = false;
  const post = (o) => { if (!cerrado) ch.postMessage(o); };
  const visto = (id) => {
    const nuevo = !pares.has(id);
    pares.set(id, performance.now());
    if (nuevo) h.ent.forEach((f) => f(id));
  };
  const ido = (id) => { if (pares.delete(id)) h.sal.forEach((f) => f(id)); };

  ch.onmessage = ({ data: o }) => {
    if (!o || o.de === yo || (o.para && o.para !== yo)) return;
    if (o.t === "adios") return ido(o.de);
    visto(o.de);
    if (o.t === "hola") post({ t: "latido", de: yo, para: o.de });
    if (o.t === "m") for (const f of oyentes.get(o.tipo) ?? []) f(JSON.parse(o.d), o.de);
  };
  post({ t: "hola", de: yo });
  const latido = setInterval(() => {
    post({ t: "latido", de: yo });
    const ahora = performance.now();
    for (const [id, t] of pares) if (ahora - t > 5000) ido(id);
  }, 1000);
  const adios = () => post({ t: "adios", de: yo });
  addEventListener("pagehide", adios);

  return {
    enviar(tipo, datos, peerId) { post({ t: "m", de: yo, para: peerId || null, tipo, d: JSON.stringify(datos) }); return Promise.resolve(); },
    on(tipo, f) { if (!oyentes.has(tipo)) oyentes.set(tipo, []); oyentes.get(tipo).push(f); },
    alEntrar: (f) => h.ent.push(f),
    alSalir: (f) => h.sal.push(f),
    alFallarConexion() { /* en local no hay WebRTC */ },
    estadoRelés: () => ({ conectados: 1, total: 1 }),
    salir() {
      if (cerrado) return;
      adios();
      cerrado = true;
      clearInterval(latido);
      removeEventListener("pagehide", adios);
      ch.close();
    },
  };
}
